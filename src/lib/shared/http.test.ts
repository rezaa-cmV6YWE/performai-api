import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime, spyOn } from 'bun:test';

import { AuthError, FetchError, GameError, MaintenanceError } from '@/lib/errors';
import { DEFAULT_HEADERS } from '@/lib/shared/consts';
import {
  assertResponsesOk,
  createGameFetch,
  followRedirects,
  upstreamFetch,
} from '@/lib/shared/http';
import { logger } from '@/lib/shared/logger';
import type { MaintenanceSchedule } from '@/lib/shared/maintenance';

const MAINTENANCE: MaintenanceSchedule = { name: 'Test NET', startHour: 4, endHour: 7 };

interface Call {
  url: string;
  init: RequestInit;
  headers: Record<string, string>;
}

/** Replaces global fetch with a queue; each call consumes the next response (or throws it). */
function mockFetch(...queue: (Response | Error)[]): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = mock(async (input: string | URL | Request, init?: RequestInit) => {
    const call = {
      url: String(input),
      init: init ?? {},
      headers: (init?.headers ?? {}) as Record<string, string>,
    };
    calls.push(call);
    const next = queue.shift();
    if (!next) throw new Error(`unexpected fetch #${calls.length} to ${call.url}`);
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return calls;
}

function redirect(location: string | null, status = 302, setCookies: string[] = []): Response {
  const headers = new Headers();
  if (location !== null) headers.set('Location', location);
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return new Response('', { status, headers });
}

function page(setCookies: string[] = [], status = 200): Response {
  const headers = new Headers();
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return new Response('<html></html>', { status, headers });
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
  // Inside the TEST NET window (04:00-07:00 JST), so maintenance messages are deterministic.
  setSystemTime(new Date('2026-09-08T05:00:00+09:00'));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  setSystemTime();
});

describe('upstreamFetch', () => {
  it('passes url and init through and returns the upstream response untouched', async () => {
    const response = new Response('body', { status: 201 });
    const calls = mockFetch(response);

    const res = await upstreamFetch('https://example.com/a?x=1', {
      method: 'POST',
      body: 'payload',
    });

    expect(res).toBe(response);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://example.com/a?x=1');
    expect(calls[0].init).toEqual({ method: 'POST', body: 'payload' });
  });

  it('logs method, status and the URL without its query', async () => {
    const debug = spyOn(logger, 'debug');
    const warn = spyOn(logger, 'warn');
    try {
      mockFetch(page());
      await upstreamFetch('https://example.com/path/to?token=secret', {
        headers: { Cookie: 'sid=secret' },
      });

      expect(warn).not.toHaveBeenCalled();
      expect(debug).toHaveBeenCalledTimes(1);
      const [fields, message] = debug.mock.calls[0] as [Record<string, unknown>, string];
      expect(message).toBe('upstream response');
      expect(fields).toMatchObject({
        method: 'GET',
        url: 'https://example.com/path/to',
        status: 200,
      });
      expect(JSON.stringify(fields)).not.toContain('secret');
    } finally {
      debug.mockRestore();
      warn.mockRestore();
    }
  });

  it('logs a 399 at debug', async () => {
    const debug = spyOn(logger, 'debug');
    const warn = spyOn(logger, 'warn');
    try {
      mockFetch(redirect('/x', 399));
      await upstreamFetch('https://example.com/a');

      expect(warn).not.toHaveBeenCalled();
      expect(debug).toHaveBeenCalledTimes(1);
    } finally {
      debug.mockRestore();
      warn.mockRestore();
    }
  });

  it('logs responses with status >= 400 at warn', async () => {
    const debug = spyOn(logger, 'debug');
    const warn = spyOn(logger, 'warn');
    try {
      mockFetch(page([], 400), page([], 503));
      await upstreamFetch('https://example.com/a');
      await upstreamFetch('https://example.com/b');

      expect(debug).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls[0][0]).toMatchObject({ url: 'https://example.com/a', status: 400 });
      expect(warn.mock.calls[1][0]).toMatchObject({ url: 'https://example.com/b', status: 503 });
    } finally {
      debug.mockRestore();
      warn.mockRestore();
    }
  });

  it('rethrows network failures unchanged after logging a warning without the query', async () => {
    const warn = spyOn(logger, 'warn');
    try {
      const failure = new TypeError('network down');
      mockFetch(failure);

      await expect(upstreamFetch('https://example.com/x?token=secret')).rejects.toBe(failure);

      expect(warn).toHaveBeenCalledTimes(1);
      const [fields, message] = warn.mock.calls[0] as [Record<string, unknown>, string];
      expect(message).toBe('upstream request failed');
      expect(fields).toMatchObject({ err: failure, method: 'GET', url: 'https://example.com/x' });
    } finally {
      warn.mockRestore();
    }
  });
});

describe('followRedirects', () => {
  it('returns a non-redirect response directly with its url and merged cookies', async () => {
    const calls = mockFetch(page(['_t=tok; Path=/', 'sid=new; Path=/']));

    const result = await followRedirects('https://game.test/home', 'sid=old; clal=c', {
      maintenance: MAINTENANCE,
    });

    expect(result.url).toBe('https://game.test/home');
    expect(result.cookie).toBe('sid=new; clal=c; _t=tok');
    expect(result.response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].init.redirect).toBe('manual');
    expect(calls[0].headers).toEqual({ ...DEFAULT_HEADERS, Cookie: 'sid=old; clal=c' });
  });

  it('omits the Cookie header when there is no cookie', async () => {
    const calls = mockFetch(page());

    const result = await followRedirects('https://game.test/home', '', {
      maintenance: MAINTENANCE,
    });

    expect(calls[0].headers).toEqual({ ...DEFAULT_HEADERS });
    expect(result.cookie).toBe('');
  });

  it('lets caller headers override the defaults and keeps the request method and body', async () => {
    const calls = mockFetch(page());

    await followRedirects('https://game.test/api', 'a=1', {
      maintenance: MAINTENANCE,
      method: 'POST',
      body: 'x=1',
      headers: { 'User-Agent': 'custom', Referer: 'https://game.test/' },
    });

    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.body).toBe('x=1');
    expect(calls[0].headers).toEqual({
      'User-Agent': 'custom',
      Referer: 'https://game.test/',
      Cookie: 'a=1',
    });
  });

  it('follows a redirect chain, resolving relative Locations and carrying cookies forward', async () => {
    const calls = mockFetch(
      redirect('/step2', 302, ['a=1; Path=/']),
      redirect('https://other.test/step3?q=1', 301, ['b=2; Path=/', 'a=overridden; Path=/']),
      page(['c=3; Path=/'])
    );

    const result = await followRedirects('https://game.test/start', 'seed=0', {
      maintenance: MAINTENANCE,
    });

    expect(calls.map((c) => c.url)).toEqual([
      'https://game.test/start',
      'https://game.test/step2',
      'https://other.test/step3?q=1',
    ]);
    expect(calls.map((c) => c.headers.Cookie)).toEqual([
      'seed=0',
      'seed=0; a=1',
      'seed=0; a=overridden; b=2',
    ]);
    expect(calls.every((c) => c.init.redirect === 'manual')).toBe(true);
    expect(result.url).toBe('https://other.test/step3?q=1');
    expect(result.cookie).toBe('seed=0; a=overridden; b=2; c=3');
    expect(result.response.status).toBe(200);
  });

  it.each([301, 302, 303])('turns a POST into a body-less GET after a %d', async (status) => {
    const calls = mockFetch(redirect('/next', status), page());

    await followRedirects('https://game.test/submit', '', {
      maintenance: MAINTENANCE,
      method: 'POST',
      body: 'x=1',
    });

    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.body).toBe('x=1');
    expect(calls[1].init.method).toBe('GET');
    expect(calls[1].init.body).toBeUndefined();
  });

  it.each([307, 308])('keeps method and body across a %d', async (status) => {
    const calls = mockFetch(redirect('/next', status), page());

    await followRedirects('https://game.test/submit', '', {
      maintenance: MAINTENANCE,
      method: 'POST',
      body: 'x=1',
    });

    expect(calls[1].init.method).toBe('POST');
    expect(calls[1].init.body).toBe('x=1');
  });

  it('keeps caller headers on every hop', async () => {
    const calls = mockFetch(redirect('/next'), page());

    await followRedirects('https://game.test/a', 'c=1', {
      maintenance: MAINTENANCE,
      headers: { Referer: 'https://game.test/' },
    });

    expect(calls[1].headers).toEqual({
      ...DEFAULT_HEADERS,
      Cookie: 'c=1',
      Referer: 'https://game.test/',
    });
  });

  it('returns a redirect response without Location as the final result, keeping its cookies', async () => {
    const calls = mockFetch(redirect(null, 302, ['x=1; Path=/']));

    const result = await followRedirects('https://game.test/a', 'c=0', {
      maintenance: MAINTENANCE,
    });

    expect(calls).toHaveLength(1);
    expect(result.url).toBe('https://game.test/a');
    expect(result.response.status).toBe(302);
    expect(result.cookie).toBe('c=0; x=1');
  });

  it('returns a non-redirect 3xx (304) and error statuses as-is without throwing', async () => {
    mockFetch(page([], 304), page([], 500));
    const a = await followRedirects('https://game.test/a', '', { maintenance: MAINTENANCE });
    const b = await followRedirects('https://game.test/b', '', { maintenance: MAINTENANCE });
    expect(a.response.status).toBe(304);
    expect(b.response.status).toBe(500);
  });

  it('follows up to the default of 5 redirects, then throws TOO_MANY_REDIRECTS', async () => {
    const calls = mockFetch(...Array.from({ length: 6 }, (_, i) => redirect(`/hop${i + 1}`)));

    const err = await followRedirects('https://game.test/hop0', '', {
      maintenance: MAINTENANCE,
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(GameError);
    expect(err).toMatchObject({ code: 'TOO_MANY_REDIRECTS', statusCode: 500 });
    expect(calls).toHaveLength(6);
  });

  it('succeeds when the final page is reached on exactly the last allowed redirect', async () => {
    const calls = mockFetch(redirect('/1'), redirect('/2'), page());

    const result = await followRedirects('https://game.test/0', '', {
      maintenance: MAINTENANCE,
      maxRedirects: 2,
    });

    expect(calls).toHaveLength(3);
    expect(result.url).toBe('https://game.test/2');
  });

  it('honours a custom maxRedirects of 0', async () => {
    const calls = mockFetch(redirect('/next'));

    const err = await followRedirects('https://game.test/a', '', {
      maintenance: MAINTENANCE,
      maxRedirects: 0,
    }).catch((e: unknown) => e);

    expect(err).toMatchObject({ code: 'TOO_MANY_REDIRECTS', statusCode: 500 });
    expect(calls).toHaveLength(1);
  });

  describe('checkAuthRedirect', () => {
    it.each([
      'https://lng-tgk-aime-gw.am-all.net/common_auth/login?site_id=x',
      '/maimai-mobile/error/',
    ])('throws AuthError for a redirect to %s without following it', async (location) => {
      const calls = mockFetch(redirect(location), page());

      const err = await followRedirects('https://game.test/home', 'sid=1', {
        maintenance: MAINTENANCE,
        checkAuthRedirect: true,
      }).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(AuthError);
      expect(err).toMatchObject({ code: 'AUTH_ERROR', statusCode: 401 });
      expect(calls).toHaveLength(1);
    });

    it('detects the auth redirect on a later hop too', async () => {
      mockFetch(redirect('/ok'), redirect('/common_auth/login'));

      await expect(
        followRedirects('https://game.test/a', '', {
          maintenance: MAINTENANCE,
          checkAuthRedirect: true,
        })
      ).rejects.toBeInstanceOf(AuthError);
    });

    it('follows login/error redirects when the check is off (default)', async () => {
      const calls = mockFetch(redirect('/common_auth/login'), page());

      const result = await followRedirects('https://game.test/a', '', {
        maintenance: MAINTENANCE,
      });

      expect(calls.map((c) => c.url)).toEqual([
        'https://game.test/a',
        'https://game.test/common_auth/login',
      ]);
      expect(result.url).toBe('https://game.test/common_auth/login');
    });

    it('follows ordinary redirects when the check is on', async () => {
      mockFetch(redirect('/maimai-mobile/home/'), page());

      const result = await followRedirects('https://game.test/a', '', {
        maintenance: MAINTENANCE,
        checkAuthRedirect: true,
      });

      expect(result.url).toBe('https://game.test/maimai-mobile/home/');
    });

    it('does not flag a final page whose own URL contains /error', async () => {
      mockFetch(page());

      const result = await followRedirects('https://game.test/error', '', {
        maintenance: MAINTENANCE,
        checkAuthRedirect: true,
      });

      expect(result.response.status).toBe(200);
    });
  });

  describe('maintenance', () => {
    it('throws MaintenanceError on an upstream 503 with the schedule name and Retry-After', async () => {
      mockFetch(page([], 503));

      const err = await followRedirects('https://game.test/a', '', {
        maintenance: MAINTENANCE,
      }).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(MaintenanceError);
      expect(err).toMatchObject({
        code: 'MAINTENANCE',
        statusCode: 503,
        message: 'Test NET is under scheduled maintenance (04:00-07:00 JST)',
        retryAfterSeconds: 7200,
      });
    });

    it('throws MaintenanceError on a redirect to a maintenance page without following it', async () => {
      const calls = mockFetch(
        redirect('https://lng-tgk-aime-gw.am-all.net/common_auth/maintenance.html'),
        page()
      );

      await expect(
        followRedirects('https://game.test/a', '', { maintenance: MAINTENANCE })
      ).rejects.toBeInstanceOf(MaintenanceError);
      expect(calls).toHaveLength(1);
    });

    it('detects maintenance on a later hop, before the auth-redirect check', async () => {
      mockFetch(redirect('/next'), redirect('/common_auth/maintenance.html'));

      await expect(
        followRedirects('https://game.test/a', '', {
          maintenance: MAINTENANCE,
          checkAuthRedirect: true,
        })
      ).rejects.toBeInstanceOf(MaintenanceError);
    });

    it('describes the outage as unscheduled outside the window', async () => {
      setSystemTime(new Date('2026-09-08T12:00:00+09:00'));
      mockFetch(page([], 503));

      const err = await followRedirects('https://game.test/a', '', {
        maintenance: MAINTENANCE,
      }).catch((e: unknown) => e);

      expect(err).toMatchObject({
        message: 'Test NET is under maintenance',
        retryAfterSeconds: undefined,
      });
    });
  });

  it('propagates network failures', async () => {
    const failure = new TypeError('network down');
    mockFetch(failure);

    await expect(
      followRedirects('https://game.test/a', '', { maintenance: MAINTENANCE })
    ).rejects.toBe(failure);
  });
});

describe('createGameFetch', () => {
  const gameFetch = createGameFetch('https://game.test/home/', MAINTENANCE);

  it('sends the Referer, User-Agent and cookie, and returns just the final response', async () => {
    const calls = mockFetch(page(['x=1']));

    const res = await gameFetch('https://game.test/page', 'sid=1; _t=2');

    expect(res.status).toBe(200);
    expect(calls[0].headers).toEqual({
      ...DEFAULT_HEADERS,
      Cookie: 'sid=1; _t=2',
      Referer: 'https://game.test/home/',
    });
  });

  it('follows redirects and sends the cookie and Referer on each hop', async () => {
    const calls = mockFetch(redirect('/next', 302, ['b=2']), page());

    const res = await gameFetch('https://game.test/page', 'a=1');

    expect(res.status).toBe(200);
    expect(calls.map((c) => c.url)).toEqual(['https://game.test/page', 'https://game.test/next']);
    expect(calls[1].headers.Cookie).toBe('a=1; b=2');
    expect(calls[1].headers.Referer).toBe('https://game.test/home/');
  });

  it('lets per-call headers override the Referer and forwards method and body', async () => {
    const calls = mockFetch(page());

    await gameFetch('https://game.test/api', 'a=1', {
      method: 'POST',
      body: 'x=1',
      headers: { Referer: 'https://game.test/other/', 'X-Extra': 'y' },
    });

    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.body).toBe('x=1');
    expect(calls[0].headers.Referer).toBe('https://game.test/other/');
    expect(calls[0].headers['X-Extra']).toBe('y');
  });

  it('throws AuthError when the site redirects to the login page (expired session)', async () => {
    mockFetch(redirect('https://lng-tgk-aime-gw.am-all.net/common_auth/login'));

    await expect(gameFetch('https://game.test/page', 'a=1')).rejects.toMatchObject({
      code: 'AUTH_ERROR',
      statusCode: 401,
    });
  });

  it('throws AuthError when the site redirects to its error page', async () => {
    mockFetch(redirect('/maimai-mobile/error/'));

    await expect(gameFetch('https://game.test/page', 'a=1')).rejects.toBeInstanceOf(AuthError);
  });

  it("throws MaintenanceError using the factory's schedule", async () => {
    mockFetch(page([], 503));

    await expect(gameFetch('https://game.test/page', 'a=1')).rejects.toMatchObject({
      code: 'MAINTENANCE',
      message: 'Test NET is under scheduled maintenance (04:00-07:00 JST)',
    });
  });
});

const res = (status: number) => new Response('', { status });

describe('assertResponsesOk', () => {
  it('does nothing when every response is ok', () => {
    expect(() => assertResponsesOk('maimai', [res(200), res(204)])).not.toThrow();
    expect(() => assertResponsesOk('maimai', [])).not.toThrow();
  });

  it.each([401, 403])('throws AuthError for a %d', (status) => {
    let err: unknown;
    try {
      assertResponsesOk('maimai', [res(200), res(status)]);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AuthError);
    expect(err).toMatchObject({
      code: 'AUTH_ERROR',
      statusCode: 401,
      message: `invalid or expired session cookie (HTTP 200, ${status})`,
    });
  });

  it('prefers AuthError over an earlier non-auth failure', () => {
    expect(() => assertResponsesOk('maimai', [res(500), res(403)])).toThrow(AuthError);
  });

  it.each([404, 429, 500, 502, 503])(
    'throws FetchError passing through upstream status %d',
    (status) => {
      let err: unknown;
      try {
        assertResponsesOk('chunithm', [res(200), res(status)]);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(FetchError);
      expect(err).not.toBeInstanceOf(AuthError);
      expect(err).toMatchObject({
        code: 'FETCH_ERROR',
        statusCode: status,
        message: `chunithm returned ${status}`,
      });
    }
  );

  it('reports the first failing response when several fail', () => {
    expect(() => assertResponsesOk('maimai', [res(200), res(404), res(500)])).toThrow(
      'maimai returned 404'
    );
  });
});
