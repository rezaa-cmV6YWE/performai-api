import { AuthError, FetchError, GameError } from '@/lib/errors';
import { DEFAULT_HEADERS, MAX_REDIRECTS } from '@/lib/shared/consts';
import { mergeCookies } from '@/lib/shared/cookies';
import { logger } from '@/lib/shared/logger';
import { assertNotMaintenance, type MaintenanceSchedule } from '@/lib/shared/maintenance';

export interface FetchWithRedirectsOptions extends RequestInit {
  maxRedirects?: number;
  checkAuthRedirect?: boolean;
  /** Schedule of the SEGA site being fetched; maintenance responses throw MaintenanceError. */
  maintenance: MaintenanceSchedule;
}

export interface RedirectResult {
  url: string;
  cookie: string;
  response: Response;
}

function isRedirect(status: number): boolean {
  return [301, 302, 303, 307, 308].includes(status);
}

/**
 * `fetch` that logs method, URL (origin + path; query dropped, it may carry tokens),
 * status and duration. Non-2xx/3xx responses and network failures log at warn.
 */
export async function upstreamFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? 'GET';
  const target = new URL(url);
  const logUrl = target.origin + target.pathname;
  const start = performance.now();

  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    const durationMs = Math.round(performance.now() - start);
    logger.warn({ err, method, url: logUrl, durationMs }, 'upstream request failed');
    throw err;
  }

  const fields = {
    method,
    url: logUrl,
    status: res.status,
    durationMs: Math.round(performance.now() - start),
  };
  if (res.status >= 400) logger.warn(fields, 'upstream response');
  else logger.debug(fields, 'upstream response');
  return res;
}

export async function followRedirects(
  startUrl: string,
  startCookie: string,
  options: FetchWithRedirectsOptions
): Promise<RedirectResult> {
  const {
    maxRedirects = MAX_REDIRECTS,
    checkAuthRedirect = false,
    maintenance,
    headers: customHeaders,
    ...restInit
  } = options;

  let currentUrl = startUrl;
  let currentCookie = startCookie;
  let redirects = 0;
  let currentInit: RequestInit = { ...restInit, headers: customHeaders };

  while (true) {
    // oxlint-disable-next-line no-await-in-loop
    const res = await upstreamFetch(currentUrl, {
      ...currentInit,
      headers: {
        ...DEFAULT_HEADERS,
        ...(currentCookie ? { Cookie: currentCookie } : {}),
        ...currentInit.headers,
      },
      redirect: 'manual',
    });
    assertNotMaintenance(res, maintenance);

    if (!isRedirect(res.status)) {
      currentCookie = mergeCookies(currentCookie, res.headers.getSetCookie());
      return { url: currentUrl, cookie: currentCookie, response: res };
    }

    if (redirects >= maxRedirects) {
      throw new GameError('too many redirects', 'TOO_MANY_REDIRECTS', 500);
    }

    const location = res.headers.get('location');
    if (!location) {
      currentCookie = mergeCookies(currentCookie, res.headers.getSetCookie());
      return { url: currentUrl, cookie: currentCookie, response: res };
    }

    if (
      checkAuthRedirect &&
      (location.includes('/common_auth/login') || location.includes('/error'))
    ) {
      throw new AuthError('session expired or invalid');
    }

    currentCookie = mergeCookies(currentCookie, res.headers.getSetCookie());
    currentUrl = new URL(location, currentUrl).toString();
    redirects++;

    if (res.status !== 307 && res.status !== 308) {
      currentInit = { ...currentInit, method: 'GET', body: undefined };
    }
  }
}

export type GameFetch = (url: string, cookie: string, init?: RequestInit) => Promise<Response>;

/** Like `GameFetch`, but also returns the cookie updated with the response's `Set-Cookie`. */
export type GameSessionFetch = (
  url: string,
  cookie: string,
  init?: RequestInit
) => Promise<RedirectResult>;

export function createGameSessionFetch(
  referer: string,
  maintenance: MaintenanceSchedule
): GameSessionFetch {
  return (url, cookie, init = {}) =>
    followRedirects(url, cookie, {
      ...init,
      checkAuthRedirect: true,
      maintenance,
      headers: { Referer: referer, ...init.headers },
    });
}

export function createGameFetch(referer: string, maintenance: MaintenanceSchedule): GameFetch {
  const sessionFetch = createGameSessionFetch(referer, maintenance);
  return async (url, cookie, init) => (await sessionFetch(url, cookie, init)).response;
}

/**
 * Throws AuthError if any response is 401/403, else FetchError (upstream status passthrough)
 * for the first non-ok one.
 */
export function assertResponsesOk(game: string, responses: readonly Response[]): void {
  if (responses.some((res) => res.status === 401 || res.status === 403)) {
    const statuses = responses.map((res) => res.status).join(', ');
    throw new AuthError(`invalid or expired session cookie (HTTP ${statuses})`);
  }
  const failed = responses.find((res) => !res.ok);
  if (failed) throw new FetchError(`${game} returned ${failed.status}`, failed.status);
}
