import { AuthError, GameError } from '@/lib/errors';
import { DEFAULT_HEADERS, SEGA_AUTH_GATEWAY_URL } from '@/lib/shared/consts';
import { cookieBag, findCookie, mergeCookies, parseCookies } from '@/lib/shared/cookies';
import { followRedirects, upstreamFetch } from '@/lib/shared/http';
import { assertNotMaintenance, type MaintenanceSchedule } from '@/lib/shared/maintenance';

export interface SegaAuthConfig {
  /** e.g. 'maimaidxex', 'chuniex' */
  siteId: string;
  /** e.g. 'https://maimaidx-eng.com/maimai-mobile/' */
  redirectUrl: string;
  /** e.g. 'https://maimai.sega.com/' */
  backUrl: string;
  /** Cookies to keep in the final filtered output */
  allowedCookies: string[];
  /** Daily window of the game site; used to describe detected maintenance. */
  maintenance: MaintenanceSchedule;
}

function buildLoginPageUrl(config: SegaAuthConfig): string {
  return (
    `${SEGA_AUTH_GATEWAY_URL}/login` +
    `?site_id=${config.siteId}` +
    `&redirect_url=${encodeURIComponent(config.redirectUrl)}` +
    `&back_url=${config.backUrl}`
  );
}

const LOGIN_POST_URL = `${SEGA_AUTH_GATEWAY_URL}/login/sid?retention=1`;

function filterCookies(cookie: string, allowed: Iterable<string>): string {
  const allowedNames = new Set(allowed);
  return Array.from(parseCookies(cookie).entries())
    .filter(([k]) => allowedNames.has(k))
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * Performs the 3-step SEGA Aime Gateway login dance:
 * 1. GET login page → capture pre-cookies
 * 2. POST credentials → validate 302 + clal cookie
 * 3. Follow redirects → acquire IP-bound session cookies (_t, userId)
 */
export async function loginSega(
  config: SegaAuthConfig,
  segaId: string,
  password: string
): Promise<string> {
  const loginPage = await upstreamFetch(buildLoginPageUrl(config), {
    headers: DEFAULT_HEADERS,
    redirect: 'manual',
  });
  assertNotMaintenance(loginPage, config.maintenance);
  const preCookies = cookieBag(loginPage.headers.getSetCookie());

  const body = new URLSearchParams({ sid: segaId, password });
  const loginRes = await upstreamFetch(LOGIN_POST_URL, {
    method: 'POST',
    headers: {
      ...DEFAULT_HEADERS,
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: preCookies,
    },
    body: body.toString(),
    redirect: 'manual',
  });
  assertNotMaintenance(loginRes, config.maintenance);

  const location = loginRes.headers.get('location') ?? '';

  if (loginRes.status !== 302) {
    throw new AuthError('invalid credentials or login blocked');
  }

  if (location.includes('/common_auth/login') || location.includes('alof=')) {
    throw new AuthError('invalid credentials');
  }

  // Exact origin match: a substring check accepts e.g. https://evil.example/?r=<origin>, and
  // the next hop would carry clal and the pre-login cookies there.
  if (URL.parse(location)?.origin !== new URL(config.redirectUrl).origin) {
    throw new GameError('unexpected login redirect', 'UNEXPECTED_REDIRECT', 500);
  }

  const clal = findCookie(loginRes.headers.getSetCookie(), 'clal');
  if (!clal) {
    throw new GameError('login succeeded but no session cookie returned', 'NO_SESSION_COOKIE', 500);
  }

  const initialCookie = mergeCookies(preCookies, loginRes.headers.getSetCookie());
  const final = await followRedirects(location, initialCookie, {
    maintenance: config.maintenance,
  });

  return filterCookies(final.cookie, config.allowedCookies);
}

/**
 * Exchanges a long-lived 'clal' token for fresh, IP-bound session cookies.
 */
export async function refreshSegaSession(
  config: SegaAuthConfig,
  clalCookie: string
): Promise<string> {
  const clalMap = parseCookies(clalCookie);
  const clal = clalMap.get('clal');
  if (!clal) {
    throw new AuthError('clal token not found in cookie');
  }

  const response = await upstreamFetch(buildLoginPageUrl(config), {
    headers: { ...DEFAULT_HEADERS, Cookie: `clal=${clal}` },
    redirect: 'manual',
  });
  assertNotMaintenance(response, config.maintenance);

  if (response.status !== 302) {
    throw new AuthError('invalid or expired clal token');
  }

  const location = response.headers.get('location');
  if (!location || location.includes('/common_auth/login') || location.includes('alof=')) {
    throw new AuthError('invalid or expired clal token');
  }

  const final = await followRedirects(location, '', { maintenance: config.maintenance });

  return filterCookies(
    final.cookie,
    config.allowedCookies.filter((c) => c !== 'clal')
  );
}

/**
 * clal exchanges in flight, by site and token. SEGA revokes a clal token that is exchanged
 * concurrently (observed: 10 parallel requests → one session, then every later exchange fails).
 */
const refreshing = new Map<string, Promise<string>>();

/**
 * Returns `cookie` unchanged when it already has a session (`_t`) or has no `clal` to refresh
 * from; otherwise exchanges `clal` for fresh IP-bound session cookies. Concurrent calls with the
 * same `clal` share one exchange.
 */
export async function ensureSegaSession(config: SegaAuthConfig, cookie: string): Promise<string> {
  const cookies = parseCookies(cookie);
  const clal = cookies.get('clal');
  if (cookies.has('_t') || !clal) return cookie;

  const key = `${config.siteId}:${clal}`;
  let session = refreshing.get(key);
  if (!session) {
    session = refreshSegaSession(config, cookie).finally(() => refreshing.delete(key));
    refreshing.set(key, session);
  }
  return session;
}
