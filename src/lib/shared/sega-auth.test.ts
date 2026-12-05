import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';

import { AuthError, GameError, MaintenanceError } from '@/lib/errors';
import { ensureChunithmSession, loginChunithmIntl } from '@/lib/games/chunithm/auth';
import { ensureMaimaiSession, loginMaimaiIntl } from '@/lib/games/maimai/auth';
import { DEFAULT_HEADERS } from '@/lib/shared/consts';
import type { SegaAuthConfig } from '@/lib/shared/sega-auth';
import { ensureSegaSession, loginSega, refreshSegaSession } from '@/lib/shared/sega-auth';

const TEST_CONFIG: SegaAuthConfig = {
  siteId: 'test_site',
  redirectUrl: 'https://test-game.com/mobile/',
  backUrl: 'https://test-game.com/',
  allowedCookies: ['clal', '_t', 'userId', 'AWSALBTG'],
  maintenance: { name: 'Test NET', startHour: 4, endHour: 7 },
};

const GATEWAY = 'https://lng-tgk-aime-gw.am-all.net/common_auth';
const TEST_LOGIN_PAGE_URL =
  `${GATEWAY}/login?site_id=test_site` +
  `&redirect_url=${encodeURIComponent('https://test-game.com/mobile/')}` +
  '&back_url=https://test-game.com/';

interface Call {
  url: string;
  init: RequestInit;
  headers: Record<string, string>;
}

/** Replaces global fetch with a response queue and returns the recorded calls. */
function mockFetch(...queue: Response[]): Call[] {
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
    return next;
  }) as unknown as typeof fetch;
  return calls;
}

function res(status: number, location: string | null = null, setCookies: string[] = []): Response {
  const headers = new Headers();
  if (location !== null) headers.set('Location', location);
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  return new Response('', { status, headers });
}

/** The three responses of a successful login: login page, credentials POST, game home. */
function loginFlow(home: Response = res(200, null, ['_t=token456; Path=/'])): Response[] {
  return [
    res(200, null, ['pre_sess=pre123; Path=/']),
    res(302, 'https://test-game.com/mobile/home', ['clal=secret_clal_123; Path=/']),
    home,
  ];
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('expected promise to reject');
}

describe('sega-auth', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    // Noon JST: outside every maintenance window, so error messages are deterministic.
    setSystemTime(new Date('2026-09-08T12:00:00+09:00'));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setSystemTime();
  });

  describe('loginSega', () => {
    it('runs the 3-step dance and returns only the allowed cookies', async () => {
      const calls = mockFetch(
        res(200, null, ['pre_sess=pre123; Path=/']),
        res(302, 'https://test-game.com/mobile/home', ['clal=secret_clal_123; Path=/']),
        res(200, null, [
          '_t=token456; Path=/',
          'userId=user789; Path=/',
          'ignored_cookie=ignore; Path=/',
          'AWSALBTG=albtg_val; Path=/',
        ])
      );

      const cookie = await loginSega(TEST_CONFIG, 'my_sega_id', 'my_password');

      expect(cookie).toBe('clal=secret_clal_123; _t=token456; userId=user789; AWSALBTG=albtg_val');
      expect(calls).toHaveLength(3);

      // Step 1: login page
      expect(calls[0].url).toBe(TEST_LOGIN_PAGE_URL);
      expect(calls[0].init.redirect).toBe('manual');
      expect(calls[0].headers).toEqual({ ...DEFAULT_HEADERS });

      // Step 2: credentials, carrying the pre-login cookies
      expect(calls[1].url).toBe(`${GATEWAY}/login/sid?retention=1`);
      expect(calls[1].init.method).toBe('POST');
      expect(calls[1].init.redirect).toBe('manual');
      expect(calls[1].headers).toEqual({
        ...DEFAULT_HEADERS,
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: 'pre_sess=pre123',
      });
      expect(calls[1].init.body).toBe('sid=my_sega_id&password=my_password');

      // Step 3: game home, carrying pre-login cookies and clal
      expect(calls[2].url).toBe('https://test-game.com/mobile/home');
      expect(calls[2].headers.Cookie).toBe('pre_sess=pre123; clal=secret_clal_123');
    });

    it('form-encodes credentials with special characters', async () => {
      const calls = mockFetch(...loginFlow());

      await loginSega(TEST_CONFIG, 'user name', 'p&ss=w+rd%');

      expect(calls[1].init.body).toBe('sid=user+name&password=p%26ss%3Dw%2Brd%25');
    });

    it('collects session cookies set across redirect hops after login', async () => {
      const calls = mockFetch(
        ...loginFlow(res(302, '/mobile/home/', ['_t=token456; Path=/'])),
        res(200, null, ['userId=user789; Path=/'])
      );

      const cookie = await loginSega(TEST_CONFIG, 'user', 'pass');

      expect(calls[3].url).toBe('https://test-game.com/mobile/home/');
      expect(cookie).toBe('clal=secret_clal_123; _t=token456; userId=user789');
    });

    it('keeps just clal when the game home sets no cookies', async () => {
      mockFetch(res(200), res(302, 'https://test-game.com/mobile/home', ['clal=c']), res(200));

      expect(await loginSega(TEST_CONFIG, 'user', 'pass')).toBe('clal=c');
    });

    it.each([200, 403, 500])(
      'throws AuthError when the login POST returns %d instead of 302',
      async (status) => {
        const calls = mockFetch(res(200), res(status));

        const err = await caught(loginSega(TEST_CONFIG, 'user', 'pass'));

        expect(err).toBeInstanceOf(AuthError);
        expect(err).toMatchObject({
          code: 'AUTH_ERROR',
          statusCode: 401,
          message: 'invalid credentials or login blocked',
        });
        expect(calls).toHaveLength(2);
      }
    );

    it.each([`${GATEWAY}/login?site_id=test_site`, 'https://test-game.com/mobile/?alof=1'])(
      'throws AuthError "invalid credentials" when redirected to %s',
      async (location) => {
        const calls = mockFetch(res(200), res(302, location, ['clal=c']));

        const err = await caught(loginSega(TEST_CONFIG, 'user', 'pass'));

        expect(err).toBeInstanceOf(AuthError);
        expect(err).toMatchObject({ statusCode: 401, message: 'invalid credentials' });
        expect(calls).toHaveLength(2);
      }
    );

    it.each([
      'https://evil-site.com/hack',
      'https://evil-site.com/?r=https://test-game.com/mobile/',
      'https://test-game.com.evil-site.com/mobile/',
      'https://test-game.com@evil-site.com/mobile/',
      'http://test-game.com/mobile/',
    ])(
      'throws UNEXPECTED_REDIRECT, without following it, on a redirect to %s',
      async (location) => {
        const calls = mockFetch(res(200), res(302, location, ['clal=c']));

        const err = await caught(loginSega(TEST_CONFIG, 'user', 'pass'));

        expect(err).toBeInstanceOf(GameError);
        expect(err).not.toBeInstanceOf(AuthError);
        expect(err).toMatchObject({ code: 'UNEXPECTED_REDIRECT', statusCode: 500 });
        expect(calls).toHaveLength(2);
      }
    );

    it('throws UNEXPECTED_REDIRECT when the 302 has no Location', async () => {
      mockFetch(res(200), res(302, null, ['clal=c']));

      expect(await caught(loginSega(TEST_CONFIG, 'user', 'pass'))).toMatchObject({
        code: 'UNEXPECTED_REDIRECT',
        statusCode: 500,
      });
    });

    it.each([
      ['is absent', ['other=123; Path=/']],
      ['is empty', ['clal=; Path=/']],
    ])('throws NO_SESSION_COOKIE when clal %s in the login response', async (_label, cookies) => {
      const calls = mockFetch(res(200), res(302, 'https://test-game.com/mobile/callback', cookies));

      const err = await caught(loginSega(TEST_CONFIG, 'user', 'pass'));

      expect(err).toBeInstanceOf(GameError);
      expect(err).toMatchObject({ code: 'NO_SESSION_COOKIE', statusCode: 500 });
      expect(calls).toHaveLength(2);
    });

    it('does not take a clal from the login page response as a session', async () => {
      mockFetch(
        res(200, null, ['clal=from_login_page']),
        res(302, 'https://test-game.com/mobile/callback')
      );

      expect(await caught(loginSega(TEST_CONFIG, 'user', 'pass'))).toMatchObject({
        code: 'NO_SESSION_COOKIE',
      });
    });

    it('throws MaintenanceError when the login page returns 503', async () => {
      const calls = mockFetch(res(503));

      const err = await caught(loginSega(TEST_CONFIG, 'user', 'pass'));

      expect(err).toBeInstanceOf(MaintenanceError);
      expect(err).toMatchObject({
        code: 'MAINTENANCE',
        statusCode: 503,
        message: 'Test NET is under maintenance',
      });
      expect(calls).toHaveLength(1);
    });

    it('throws MaintenanceError when the login POST redirects to the maintenance page', async () => {
      mockFetch(res(200), res(302, `${GATEWAY}/maintenance.html`));

      const err = await caught(loginSega(TEST_CONFIG, 'user', 'pass'));

      expect(err).toBeInstanceOf(MaintenanceError);
      expect(err).toMatchObject({ statusCode: 503 });
    });

    it('reports scheduled maintenance with Retry-After when the outage is inside the window', async () => {
      setSystemTime(new Date('2026-09-08T05:00:00+09:00'));
      mockFetch(res(503));

      expect(await caught(loginSega(TEST_CONFIG, 'user', 'pass'))).toMatchObject({
        message: 'Test NET is under scheduled maintenance (04:00-07:00 JST)',
        retryAfterSeconds: 7200,
      });
    });

    it('throws MaintenanceError when the game goes into maintenance after login', async () => {
      mockFetch(...loginFlow(res(503)));

      expect(await caught(loginSega(TEST_CONFIG, 'user', 'pass'))).toBeInstanceOf(MaintenanceError);
    });

    it('propagates network failures', async () => {
      globalThis.fetch = mock(async () => {
        throw new TypeError('network down');
      }) as unknown as typeof fetch;

      expect(await caught(loginSega(TEST_CONFIG, 'user', 'pass'))).toBeInstanceOf(TypeError);
    });
  });

  describe('refreshSegaSession', () => {
    it('exchanges clal for fresh session cookies, dropping clal and unlisted cookies', async () => {
      const calls = mockFetch(
        res(302, 'https://test-game.com/mobile/home'),
        res(200, null, [
          '_t=new_token; Path=/',
          'userId=new_user; Path=/',
          'clal=rotated; Path=/',
          'ignored=1; Path=/',
          'AWSALBTG=lb; Path=/',
        ])
      );

      const cookie = await refreshSegaSession(TEST_CONFIG, 'clal=my_clal_token');

      expect(cookie).toBe('_t=new_token; userId=new_user; AWSALBTG=lb');
      expect(calls).toHaveLength(2);
      expect(calls[0].url).toBe(TEST_LOGIN_PAGE_URL);
      expect(calls[0].init.redirect).toBe('manual');
      expect(calls[0].headers).toEqual({ ...DEFAULT_HEADERS, Cookie: 'clal=my_clal_token' });
      // the redirect target is fetched without any cookie
      expect(calls[1].url).toBe('https://test-game.com/mobile/home');
      expect(calls[1].headers).toEqual({ ...DEFAULT_HEADERS });
    });

    it('sends only the clal cookie from the input', async () => {
      const calls = mockFetch(res(302, 'https://test-game.com/mobile/home'), res(200));

      await refreshSegaSession(TEST_CONFIG, 'userId=old; clal=my_clal_token; AWSALBTG=old');

      expect(calls[0].headers.Cookie).toBe('clal=my_clal_token');
    });

    it('throws AuthError without any request when clal is missing from the input', async () => {
      const calls = mockFetch();

      const err = await caught(refreshSegaSession(TEST_CONFIG, 'other=cookie'));

      expect(err).toBeInstanceOf(AuthError);
      expect(err).toMatchObject({ statusCode: 401, message: 'clal token not found in cookie' });
      expect(calls).toHaveLength(0);
    });

    it.each([200, 401, 500])(
      'throws AuthError when the gateway answers %d instead of 302',
      async (status) => {
        mockFetch(res(status));

        const err = await caught(refreshSegaSession(TEST_CONFIG, 'clal=expired_token'));

        expect(err).toBeInstanceOf(AuthError);
        expect(err).toMatchObject({
          statusCode: 401,
          message: 'invalid or expired clal token',
        });
      }
    );

    it.each([
      ['the login page', `${GATEWAY}/login?site_id=test_site`],
      ['an alof failure', 'https://test-game.com/mobile/?alof=1'],
      ['no Location', null],
    ])('throws AuthError when the 302 points to %s', async (_label, location) => {
      const calls = mockFetch(res(302, location));

      const err = await caught(refreshSegaSession(TEST_CONFIG, 'clal=expired_token'));

      expect(err).toBeInstanceOf(AuthError);
      expect(err).toMatchObject({ statusCode: 401, message: 'invalid or expired clal token' });
      expect(calls).toHaveLength(1);
    });

    it('throws MaintenanceError on a 503 from the gateway', async () => {
      mockFetch(res(503));

      expect(await caught(refreshSegaSession(TEST_CONFIG, 'clal=token'))).toBeInstanceOf(
        MaintenanceError
      );
    });

    it('throws MaintenanceError when the gateway redirects to the maintenance page', async () => {
      mockFetch(res(302, `${GATEWAY}/maintenance.html`));

      expect(await caught(refreshSegaSession(TEST_CONFIG, 'clal=token'))).toBeInstanceOf(
        MaintenanceError
      );
    });

    it('throws MaintenanceError when the game answers 503 after the redirect', async () => {
      mockFetch(res(302, 'https://test-game.com/mobile/home'), res(503));

      expect(await caught(refreshSegaSession(TEST_CONFIG, 'clal=token'))).toBeInstanceOf(
        MaintenanceError
      );
    });
  });

  describe('ensureSegaSession', () => {
    it('returns the cookie untouched, without requests, when it already has a session', async () => {
      const calls = mockFetch();
      const cookie = 'clal=c; _t=t; userId=u';

      expect(await ensureSegaSession(TEST_CONFIG, cookie)).toBe(cookie);
      expect(calls).toHaveLength(0);
    });

    it('returns the cookie untouched, without requests, when there is no clal to refresh from', async () => {
      const calls = mockFetch();

      expect(await ensureSegaSession(TEST_CONFIG, 'userId=u')).toBe('userId=u');
      expect(await ensureSegaSession(TEST_CONFIG, '')).toBe('');
      expect(calls).toHaveLength(0);
    });

    it('refreshes a clal-only cookie into fresh session cookies', async () => {
      const calls = mockFetch(
        res(302, 'https://test-game.com/mobile/home'),
        res(200, null, ['_t=fresh; Path=/', 'userId=fresh_user; Path=/'])
      );

      expect(await ensureSegaSession(TEST_CONFIG, 'clal=my_clal')).toBe(
        '_t=fresh; userId=fresh_user'
      );
      expect(calls[0].headers.Cookie).toBe('clal=my_clal');
    });

    it('shares one exchange between concurrent calls with the same clal', async () => {
      const calls = mockFetch(
        res(302, 'https://test-game.com/mobile/home'),
        res(200, null, ['_t=shared; Path=/', 'userId=u; Path=/']),
        res(302, 'https://test-game.com/mobile/home'),
        res(200, null, ['_t=later; Path=/', 'userId=u; Path=/'])
      );

      const concurrent = await Promise.all([
        ensureSegaSession(TEST_CONFIG, 'clal=same'),
        ensureSegaSession(TEST_CONFIG, 'clal=same; AWSALBTG=x'),
      ]);

      expect(concurrent).toEqual(['_t=shared; userId=u', '_t=shared; userId=u']);
      expect(calls).toHaveLength(2);
      // Once settled, the next call exchanges again.
      expect(await ensureSegaSession(TEST_CONFIG, 'clal=same')).toBe('_t=later; userId=u');
      expect(calls).toHaveLength(4);
    });

    it('rejects every concurrent caller when the shared exchange fails', async () => {
      mockFetch(res(302, `${GATEWAY}/login?site_id=test_site`));

      const results = await Promise.allSettled([
        ensureSegaSession(TEST_CONFIG, 'clal=expired_shared'),
        ensureSegaSession(TEST_CONFIG, 'clal=expired_shared'),
      ]);

      expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    });

    it('surfaces AuthError when the clal token has expired', async () => {
      mockFetch(res(302, `${GATEWAY}/login?site_id=test_site`));

      expect(await caught(ensureSegaSession(TEST_CONFIG, 'clal=expired'))).toBeInstanceOf(
        AuthError
      );
    });
  });

  describe('game wrappers', () => {
    const allowed = 'clal=token; _t=t; userId=u; AWSALBTG=a; AWSALBTGCORS=b';
    const sessionCookies = ['_t=t', 'userId=u', 'AWSALBTG=a', 'AWSALBTGCORS=b', 'junk=x'];

    describe.each([
      {
        name: 'chunithm',
        login: loginChunithmIntl,
        ensure: ensureChunithmSession,
        home: 'https://chunithm-net-eng.com/mobile/home',
        loginPageUrl:
          `${GATEWAY}/login?site_id=chuniex` +
          `&redirect_url=${encodeURIComponent('https://chunithm-net-eng.com/mobile/')}` +
          '&back_url=https://chunithm.sega.com/',
        maintenanceName: 'CHUNITHM-NET',
      },
      {
        name: 'maimai',
        login: loginMaimaiIntl,
        ensure: ensureMaimaiSession,
        home: 'https://maimaidx-eng.com/maimai-mobile/home',
        loginPageUrl:
          `${GATEWAY}/login?site_id=maimaidxex` +
          `&redirect_url=${encodeURIComponent('https://maimaidx-eng.com/maimai-mobile/')}` +
          '&back_url=https://maimai.sega.com/',
        maintenanceName: 'maimai DX NET',
      },
    ])('$name', ({ login, ensure, home, loginPageUrl, maintenanceName }) => {
      it('login uses the game site id and URLs and keeps its allowed cookies', async () => {
        const calls = mockFetch(
          res(200),
          res(302, home, ['clal=token; Path=/']),
          res(
            200,
            null,
            sessionCookies.map((c) => `${c}; Path=/`)
          )
        );

        const cookie = await login('sid', 'pass');

        expect(calls[0].url).toBe(loginPageUrl);
        expect(calls[2].url).toBe(home);
        expect(cookie).toBe(allowed);
      });

      it('login rejects a redirect to another game origin', async () => {
        mockFetch(res(200), res(302, 'https://example.com/home', ['clal=token']));

        expect(await caught(login('sid', 'pass'))).toMatchObject({ code: 'UNEXPECTED_REDIRECT' });
      });

      it('login reports maintenance under the game name', async () => {
        mockFetch(res(503));

        expect(await caught(login('sid', 'pass'))).toMatchObject({
          code: 'MAINTENANCE',
          message: `${maintenanceName} is under maintenance`,
        });
      });

      it('ensure refreshes a clal-only cookie through the same login page', async () => {
        const calls = mockFetch(
          res(302, home),
          res(
            200,
            null,
            sessionCookies.map((c) => `${c}; Path=/`)
          )
        );

        const cookie = await ensure('clal=token');

        expect(calls[0].url).toBe(loginPageUrl);
        expect(cookie).toBe('_t=t; userId=u; AWSALBTG=a; AWSALBTGCORS=b');
      });

      it('ensure leaves a cookie that already has a session alone', async () => {
        const calls = mockFetch();

        expect(await ensure('clal=token; _t=t')).toBe('clal=token; _t=t');
        expect(calls).toHaveLength(0);
      });
    });
  });
});
