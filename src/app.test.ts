import { afterEach, beforeEach, describe, expect, it, mock, setSystemTime } from 'bun:test';

import { app } from '@/app';
import { photoLink } from '@/lib/games/maimai/photo-link';

process.env.PHOTO_URL_SECRET = 'app-test-secret-0123456789abcdef01234567';

// -- fetch stubbing ---------------------------------------------------------------------------

const realFetch = globalThis.fetch;
const unmatched: string[] = [];

type Upstream = (url: string, init: RequestInit) => Response | undefined;

/** Replaces `fetch`; a request `upstream` does not answer fails the test in `afterEach`. */
function stubFetch(upstream: Upstream) {
  globalThis.fetch = mock(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const response = upstream(url, init);
    if (!response) {
      unmatched.push(`${init.method ?? 'GET'} ${url}`);
      throw new Error(`unexpected upstream request: ${url}`);
    }
    return response;
  }) as unknown as typeof fetch;
}

// Nothing may leave the process unless a test says what answers it.
beforeEach(() => {
  stubFetch(() => undefined);
});

afterEach(() => {
  globalThis.fetch = realFetch;
  setSystemTime();
  expect(unmatched.splice(0)).toEqual([]);
});

// -- helpers ----------------------------------------------------------------------------------

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface ErrorBody {
  error: { code: string; message: string };
}

type Game = 'maimai' | 'chunithm';

const PHOTO_ID = '4cf49e3f34a042f2a4c24a7ea7574fa8';
// The photo route takes a signed token, not the cookie header; `x` passes validation only.
const PHOTO_ROUTE = `album/${PHOTO_ID}?token=x` as const;
const PHOTO_URL = `https://maimaidx-eng.com/maimai-mobile/img/photo/user/${PHOTO_ID}`;
const ALBUM_URL = 'https://maimaidx-eng.com/maimai-mobile/playerData/photo/';

type Route = 'login' | 'profile' | 'rating' | 'stats' | 'album' | typeof PHOTO_ROUTE;

const COOKIE_HEADERS: Record<Game, string> = {
  maimai: 'x-maimai-cookie',
  chunithm: 'x-chunithm-cookie',
};

/** A request to `/v1/<server>/<game>/<route>` that is valid apart from the server. */
function requestFor(game: Game, server: string, route: Route): Request {
  const url = `http://localhost/v1/${server}/${game}/${route}`;
  if (route === 'login') {
    return new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ segaId: 'user', password: 'pw' }),
    });
  }
  return new Request(url, { headers: { [COOKIE_HEADERS[game]]: 'dummy-cookie' } });
}

// -- request ids, redirect and documentation --------------------------------------------------

describe('API routes and documentation', () => {
  describe('request ids', () => {
    it.each([
      ['/docs/json', 200],
      ['/does-not-exist', 404],
      ['/v1/intl/maimai/profile', 422],
    ])('GET %s (%i) carries a generated x-request-id', async (path, expected) => {
      const res = await app.handle(new Request(`http://localhost${path}`));
      expect(res.status).toBe(expected);
      expect(res.headers.get('x-request-id')).toMatch(UUID_V4);
    });

    it('uses a different id for every request', async () => {
      const [first, second] = await Promise.all([
        app.handle(new Request('http://localhost/does-not-exist')),
        app.handle(new Request('http://localhost/does-not-exist')),
      ]);
      expect(first.headers.get('x-request-id')).not.toBe(second.headers.get('x-request-id'));
    });
  });

  describe('GET /', () => {
    it('redirects to /docs', async () => {
      const res = await app.handle(new Request('http://localhost/'));
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/docs');
    });
  });

  describe('OpenAPI specification endpoints', () => {
    interface Parameter {
      name: string;
      in: string;
      required?: boolean;
      schema: unknown;
    }

    interface Spec {
      openapi: string;
      info: { title: string; version: string };
      paths: Record<string, Record<string, { parameters: Parameter[] }>>;
    }

    async function getSpec() {
      const res = await app.handle(new Request('http://localhost/docs/json'));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');
      return (await res.json()) as Spec;
    }

    it('GET /docs/json describes the API', async () => {
      const spec = await getSpec();
      expect(spec.openapi).toMatch(/^3\.\d+\.\d+$/);
      expect(spec.info).toMatchObject({ title: 'performai API', version: '1.0.0' });
    });

    it('documents every public route and method, and not the redirect from /', async () => {
      const spec = await getSpec();
      const documented = Object.fromEntries(
        Object.entries(spec.paths).map(([path, operations]) => [path, Object.keys(operations)])
      );
      expect(documented).toEqual({
        '/v1/{server}/maimai/login': ['post'],
        '/v1/{server}/maimai/profile': ['get'],
        '/v1/{server}/maimai/rating': ['get'],
        '/v1/{server}/maimai/stats': ['get'],
        '/v1/{server}/maimai/album': ['get'],
        '/v1/{server}/maimai/album/{photoId}': ['get'],
        '/v1/{server}/maimai/friends': ['get'],
        '/v1/{server}/chunithm/login': ['post'],
        '/v1/{server}/chunithm/profile': ['get'],
        '/v1/{server}/chunithm/rating': ['get'],
      });
    });

    it.each([
      ['/v1/{server}/maimai/profile', 'x-maimai-cookie'],
      ['/v1/{server}/maimai/rating', 'x-maimai-cookie'],
      ['/v1/{server}/maimai/stats', 'x-maimai-cookie'],
      ['/v1/{server}/maimai/album', 'x-maimai-cookie'],
      ['/v1/{server}/maimai/friends', 'x-maimai-cookie'],
      ['/v1/{server}/chunithm/profile', 'x-chunithm-cookie'],
      ['/v1/{server}/chunithm/rating', 'x-chunithm-cookie'],
    ])('documents %s as requiring the %s header', async (path, header) => {
      const spec = await getSpec();
      expect(spec.paths[path].get.parameters).toContainEqual(
        expect.objectContaining({ name: header, in: 'header', required: true })
      );
    });

    it('documents the album photo id path parameter', async () => {
      const spec = await getSpec();
      expect(spec.paths['/v1/{server}/maimai/album/{photoId}'].get.parameters).toContainEqual(
        expect.objectContaining({ name: 'photoId', in: 'path', required: true })
      );
    });

    // @elysiajs/openapi drops a query schema it cannot convert, without an error. The stats
    // description mentions `prism-plus` too, so look at the parameter schemas themselves.
    it('documents the stats version and difficulty filters with their allowed values', async () => {
      const spec = await getSpec();
      const query = spec.paths['/v1/{server}/maimai/stats'].get.parameters.filter(
        (parameter) => parameter.in === 'query'
      );
      expect(query.map(({ name, required }) => [name, required])).toEqual([
        ['version', false],
        ['difficulty', false],
      ]);
      const [version, difficulty] = query.map(({ schema }) => JSON.stringify(schema));
      expect(version).toContain('"prism-plus"');
      expect(difficulty).toContain('"remaster"');
    });
  });

  describe('Scalar API reference endpoints', () => {
    it('GET /docs returns the Scalar page, which points at a working OpenAPI document', async () => {
      const res = await app.handle(new Request('http://localhost/docs'));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');

      const html = await res.text();
      const configuration = /data-configuration='([^']*)'/.exec(html)?.[1];
      expect(configuration).toBeString();
      const scalar: { url: string } = JSON.parse(String(configuration));
      // The page lives at /docs, so the document URL resolves relative to that.
      const spec = await app.handle(new Request(new URL(scalar.url, 'http://localhost/docs').href));
      expect(spec.status).toBe(200);
      expect(spec.headers.get('content-type')).toContain('application/json');
    });
  });

  // -- request validation and routing ---------------------------------------------------------

  describe('Route validation and not-implemented handlers', () => {
    describe('session cookie header', () => {
      const endpoints: [Game, Route][] = [
        ['maimai', 'profile'],
        ['maimai', 'rating'],
        ['maimai', 'stats'],
        ['maimai', 'album'],
        ['chunithm', 'profile'],
        ['chunithm', 'rating'],
      ];

      it.each(endpoints)('%s %s fails on a missing cookie header', async (game, route) => {
        const res = await app.handle(new Request(`http://localhost/v1/intl/${game}/${route}`));
        expect(res.status).toBe(422);
        const body = (await res.json()) as ErrorBody;
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it.each(endpoints)('%s %s fails on an empty cookie header', async (game, route) => {
        const res = await app.handle(
          new Request(`http://localhost/v1/intl/${game}/${route}`, {
            headers: { [COOKIE_HEADERS[game]]: '' },
          })
        );
        expect(res.status).toBe(422);
        const body = (await res.json()) as ErrorBody;
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });
    });

    describe('login body', () => {
      const bodies: [string, unknown][] = [
        ['an empty object', {}],
        ['a missing password', { segaId: 'user' }],
        ['a missing segaId', { password: 'pw' }],
        ['an empty segaId', { segaId: '', password: 'pw' }],
        ['an empty password', { segaId: 'user', password: '' }],
        ['a non-string segaId', { segaId: 1, password: 'pw' }],
      ];

      const cases = (['maimai', 'chunithm'] as const).flatMap((game) =>
        bodies.map(([name, body]) => [game, name, body] as const)
      );

      it.each(cases)('%s login fails on %s', async (game, _name, body) => {
        const res = await app.handle(
          new Request(`http://localhost/v1/intl/${game}/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          })
        );
        expect(res.status).toBe(422);
        const parsed = (await res.json()) as ErrorBody;
        expect(parsed.error.code).toBe('VALIDATION_ERROR');
      });

      it.each(['maimai', 'chunithm'])('%s login fails without a body', async (game) => {
        const res = await app.handle(
          new Request(`http://localhost/v1/intl/${game}/login`, { method: 'POST' })
        );
        expect(res.status).toBe(422);
        const body = (await res.json()) as ErrorBody;
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });

      it.each(['maimai', 'chunithm'])(
        '%s login returns 400 BAD_REQUEST on malformed JSON',
        async (game) => {
          const res = await app.handle(
            new Request(`http://localhost/v1/intl/${game}/login`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: '{bad',
            })
          );
          expect(res.status).toBe(400);
          expect(await res.json()).toEqual({
            error: { code: 'BAD_REQUEST', message: 'malformed request body' },
          });
        }
      );
    });

    describe('validation error messages', () => {
      it('name the failing body field without echoing the submitted password', async () => {
        const res = await app.handle(
          new Request('http://localhost/v1/intl/maimai/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ segaId: '', password: 'hunter2-secret' }),
          })
        );
        expect(res.status).toBe(422);
        const { message } = ((await res.json()) as ErrorBody).error;
        expect(message).toContain('body segaId:');
        expect(message).not.toContain('hunter2-secret');
      });

      it('name the missing header without echoing the other request headers', async () => {
        const res = await app.handle(
          new Request('http://localhost/v1/intl/chunithm/profile', {
            headers: { authorization: 'Bearer header-secret', cookie: 'clal=cookie-secret' },
          })
        );
        expect(res.status).toBe(422);
        const { message } = ((await res.json()) as ErrorBody).error;
        expect(message).toContain('headers x-chunithm-cookie:');
        expect(message).not.toContain('header-secret');
        expect(message).not.toContain('cookie-secret');
      });
    });

    describe('server parameter', () => {
      const routes: Route[] = ['login', 'profile', 'rating', 'stats', 'album', PHOTO_ROUTE];

      const unsupported = ['jp', 'cn'].flatMap((server) =>
        routes.map((route) => [server, route] as const)
      );

      it.each(unsupported)(
        'maimai on %s: %s returns 501 NOT_IMPLEMENTED',
        async (server, route) => {
          const res = await app.handle(requestFor('maimai', server, route));
          expect(res.status).toBe(501);
          expect(await res.json()).toEqual({
            error: {
              code: 'NOT_IMPLEMENTED',
              message: `server '${server}' not yet supported for maimai`,
            },
          });
        }
      );

      const invalid = [
        ...routes.map((route) => ['maimai', 'xx', route] as const),
        ...['jp', 'cn', 'xx'].flatMap((server) =>
          (['login', 'profile', 'rating'] as const).map(
            (route) => ['chunithm', server, route] as const
          )
        ),
      ];

      it.each(invalid)('%s on %s: %s returns 422 VALIDATION_ERROR', async (game, server, route) => {
        const res = await app.handle(requestFor(game, server, route));
        expect(res.status).toBe(422);
        const body = (await res.json()) as ErrorBody;
        expect(body.error.code).toBe('VALIDATION_ERROR');
      });
    });

    describe('unknown routes', () => {
      it.each(['/does-not-exist', '/v1/intl/ongeki/profile'])(
        'GET %s returns 404 NOT_FOUND',
        async (path) => {
          const res = await app.handle(new Request(`http://localhost${path}`));
          expect(res.status).toBe(404);
          expect(res.headers.get('content-type')).toContain('application/json');
          expect(await res.json()).toEqual({
            error: { code: 'NOT_FOUND', message: 'route not found' },
          });
        }
      );
    });
  });

  // -- failures of the SEGA sites -------------------------------------------------------------

  describe('upstream failures', () => {
    // Fixed instants on a Tuesday (JST): maimai DX NET's window is 01:00-02:00, CHUNITHM-NET's
    // is 04:00-07:00.
    const SITES = {
      maimai: {
        scheduled: {
          at: '2026-09-08T01:30:00+09:00',
          retryAfter: '1800',
          message: 'maimai DX NET is under scheduled maintenance (01:00-02:00 JST)',
        },
        emergency: {
          at: '2026-09-08T12:00:00+09:00',
          message: 'maimai DX NET is under maintenance',
        },
      },
      chunithm: {
        scheduled: {
          at: '2026-09-08T05:00:00+09:00',
          retryAfter: '7200',
          message: 'CHUNITHM-NET is under scheduled maintenance (04:00-07:00 JST)',
        },
        emergency: {
          at: '2026-09-08T12:00:00+09:00',
          message: 'CHUNITHM-NET is under maintenance',
        },
      },
    } as const;

    const LOGIN_PAGE = 'https://lng-tgk-aime-gw.am-all.net/common_auth/login?site_id=any';
    const MAINTENANCE_PAGE = 'https://lng-tgk-aime-gw.am-all.net/common_auth/maintenance.html';

    const OTOGEDB_ORIGIN = 'https://raw.githubusercontent.com/zvuc/otoge-db/';

    const SEGA_ORIGINS = [
      'https://maimaidx-eng.com/',
      'https://chunithm-net-eng.com/',
      'https://lng-tgk-aime-gw.am-all.net/',
    ];

    /** Every SEGA request gets `sega()`; OtogeDB (the rating flows need it) answers normally. */
    function serveUpstream(sega: () => Response) {
      stubFetch((url) => {
        if (url.startsWith(OTOGEDB_ORIGIN)) return Response.json([]);
        return SEGA_ORIGINS.some((origin) => url.startsWith(origin)) ? sega() : undefined;
      });
    }

    const endpoints: [string, Game, Route][] = [
      ['maimai profile', 'maimai', 'profile'],
      ['maimai rating', 'maimai', 'rating'],
      ['maimai stats', 'maimai', 'stats'],
      ['maimai album', 'maimai', 'album'],
      ['chunithm profile', 'chunithm', 'profile'],
      ['chunithm rating', 'chunithm', 'rating'],
    ];

    describe.each(endpoints)('%s', (_name, game, route) => {
      const call = (cookie = '_t=abc; userId=1') =>
        app.handle(
          new Request(`http://localhost/v1/intl/${game}/${route}`, {
            headers: { [COOKIE_HEADERS[game]]: cookie },
          })
        );

      it('returns 401 AUTH_ERROR when SEGA redirects to the login page', async () => {
        serveUpstream(() => new Response(null, { status: 302, headers: { location: LOGIN_PAGE } }));

        const res = await call();

        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({
          error: { code: 'AUTH_ERROR', message: 'session expired or invalid' },
        });
      });

      it.each([401, 403])('returns 401 AUTH_ERROR when SEGA answers HTTP %i', async (status) => {
        serveUpstream(() => new Response('denied', { status }));

        const res = await call();

        expect(res.status).toBe(401);
        const body = (await res.json()) as ErrorBody;
        expect(body.error.code).toBe('AUTH_ERROR');
        expect(body.error.message).toStartWith('invalid or expired session cookie');
      });

      it.each([404, 500, 502])('passes SEGA HTTP %i through as FETCH_ERROR', async (status) => {
        serveUpstream(() => new Response('upstream broke', { status }));

        const res = await call();

        expect(res.status).toBe(status);
        expect(await res.json()).toEqual({
          error: { code: 'FETCH_ERROR', message: `${game} returned ${status}` },
        });
      });

      it('returns 503 MAINTENANCE with Retry-After during the scheduled window', async () => {
        setSystemTime(new Date(SITES[game].scheduled.at));
        serveUpstream(() => new Response('Sorry, servers are under maintenance.', { status: 503 }));

        const res = await call();

        expect(res.status).toBe(503);
        expect(res.headers.get('retry-after')).toBe(SITES[game].scheduled.retryAfter);
        expect(res.headers.get('x-request-id')).toMatch(UUID_V4);
        expect(await res.json()).toEqual({
          error: { code: 'MAINTENANCE', message: SITES[game].scheduled.message },
        });
      });

      it('returns 503 MAINTENANCE without Retry-After outside the scheduled window', async () => {
        setSystemTime(new Date(SITES[game].emergency.at));
        serveUpstream(() => new Response('Sorry, servers are under maintenance.', { status: 503 }));

        const res = await call();

        expect(res.status).toBe(503);
        expect(res.headers.has('retry-after')).toBe(false);
        expect(await res.json()).toEqual({
          error: { code: 'MAINTENANCE', message: SITES[game].emergency.message },
        });
      });

      it('returns 503 MAINTENANCE when SEGA redirects to its maintenance page', async () => {
        setSystemTime(new Date(SITES[game].scheduled.at));
        serveUpstream(
          () => new Response(null, { status: 302, headers: { location: MAINTENANCE_PAGE } })
        );

        const res = await call();

        expect(res.status).toBe(503);
        expect(res.headers.get('retry-after')).toBe(SITES[game].scheduled.retryAfter);
        expect(await res.json()).toEqual({
          error: { code: 'MAINTENANCE', message: SITES[game].scheduled.message },
        });
      });

      it('returns 401 AUTH_ERROR when the clal token cannot be exchanged for a session', async () => {
        serveUpstream(() => new Response('<html>login</html>'));

        const res = await call('clal=expired');

        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({
          error: { code: 'AUTH_ERROR', message: 'invalid or expired clal token' },
        });
      });

      it('returns 503 MAINTENANCE when the gateway is down while exchanging a clal token', async () => {
        setSystemTime(new Date(SITES[game].scheduled.at));
        serveUpstream(() => new Response('Sorry, servers are under maintenance.', { status: 503 }));

        const res = await call('clal=token');

        expect(res.status).toBe(503);
        expect(res.headers.get('retry-after')).toBe(SITES[game].scheduled.retryAfter);
        expect(await res.json()).toEqual({
          error: { code: 'MAINTENANCE', message: SITES[game].scheduled.message },
        });
      });

      it('hides the cause of an unexpected failure behind a generic 500 INTERNAL_ERROR', async () => {
        serveUpstream(() => {
          throw new TypeError('connect ECONNREFUSED 10.0.0.5:443 (cookie _t=secret-token)');
        });

        const res = await call();

        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({
          error: { code: 'INTERNAL_ERROR', message: 'internal error' },
        });
      });
    });

    it('extends the maimai maintenance window to 04:00 on Wednesdays', async () => {
      setSystemTime(new Date('2026-09-09T03:00:00+09:00'));
      serveUpstream(() => new Response('Sorry, servers are under maintenance.', { status: 503 }));

      const res = await app.handle(requestFor('maimai', 'intl', 'profile'));

      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('3600');
      expect(await res.json()).toEqual({
        error: {
          code: 'MAINTENANCE',
          message: 'maimai DX NET is under scheduled maintenance (01:00-04:00 JST)',
        },
      });
    });
  });

  describe('maimai album', () => {
    const get = (path: string) => app.handle(new Request(`http://localhost${path}`));
    const link = () => photoLink('_t=abc; userId=1', PHOTO_ID);
    const emptyPhoto = () => new Response(null, { headers: { 'content-type': 'image/jpeg' } });
    const LOGIN_REDIRECT = {
      status: 302,
      headers: { location: 'https://lng-tgk-aime-gw.am-all.net/common_auth/login?site_id=any' },
    };

    it('GET /album lists the photos with links that serve them without the cookie header', async () => {
      const page = `
        <div class="m_10 p_5 f_0">
          <div class="see_through_block">Round1 Arcade</div>
          <div class="block_info">2026/12/01 21:34</div>
          <div class="p_r music_master_score_back"><img class="music_kind_icon" src="https://maimaidx-eng.com/maimai-mobile/img/music_dx.png"></div>
          <div class="black_block">Garakuta   Doll Play</div>
          <img class="w_430" src="${PHOTO_URL}">
        </div>`;
      const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      const photoCookies: (string | null)[] = [];
      stubFetch((url, init) => {
        if (url === ALBUM_URL)
          return new Response(page, { headers: { 'content-type': 'text/html' } });
        if (url === PHOTO_URL) {
          photoCookies.push(new Headers(init.headers).get('cookie'));
          return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
        }
      });

      const res = await app.handle(
        new Request('http://localhost/v1/intl/maimai/album', {
          headers: { 'x-maimai-cookie': 'clal=long-lived; _t=abc; userId=1' },
        })
      );

      expect(res.status).toBe(200);
      const { data } = (await res.json()) as { data: { photos: { image: string }[] } };
      const [{ image, ...photo }] = data.photos;
      expect(photo).toEqual({
        name: 'Garakuta Doll Play',
        type: 'dx',
        difficulty: 'master',
        takenAt: '2026-12-01T21:34:00+09:00',
        photoId: PHOTO_ID,
        sourceUrl: PHOTO_URL,
        venue: 'Round1 Arcade',
      });
      expect(image).toMatch(
        new RegExp(`^/v1/intl/maimai/album/${PHOTO_ID}\\?token=[A-Za-z0-9_-]+$`)
      );

      // A plain <img src>: no cookie header.
      const photoRes = await get(image);

      expect(photoRes.status).toBe(200);
      expect(photoRes.headers.get('content-type')).toBe('image/jpeg');
      expect(photoRes.headers.get('cache-control')).toBe('private, max-age=86400');
      expect(new Uint8Array(await photoRes.arrayBuffer())).toEqual(jpeg);
      expect(photoCookies).toEqual(['_t=abc; userId=1']);
    });

    // maimai DX NET answers an unknown photo and a rejected session alike: 200, empty body.
    it('returns 404 NOT_FOUND for an empty photo when the session still opens the album', async () => {
      stubFetch((url) => {
        if (url === PHOTO_URL) return emptyPhoto();
        if (url === ALBUM_URL) return new Response('<html></html>');
      });

      const res = await get(link());

      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        error: { code: 'NOT_FOUND', message: 'photo not found' },
      });
    });

    it('returns 401 AUTH_ERROR for an empty photo when the album redirects to login', async () => {
      stubFetch((url) => {
        if (url === PHOTO_URL) return emptyPhoto();
        if (url === ALBUM_URL) return new Response(null, LOGIN_REDIRECT);
      });

      const res = await get(link());

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        error: { code: 'AUTH_ERROR', message: 'session expired or invalid' },
      });
    });

    it.each([
      ['redirects to login', () => new Response(null, LOGIN_REDIRECT), 401, 'AUTH_ERROR'],
      ['answers 500', () => new Response('broke', { status: 500 }), 500, 'FETCH_ERROR'],
      [
        'is under maintenance',
        () => new Response('maintenance', { status: 503 }),
        503,
        'MAINTENANCE',
      ],
    ] as const)('maps a photo fetch where SEGA %s to %i %s', async (_case, sega, status, code) => {
      stubFetch((url) => (url.startsWith('https://maimaidx-eng.com/') ? sega() : undefined));

      const res = await get(link());

      expect(res.status).toBe(status);
      expect(((await res.json()) as ErrorBody).error.code).toBe(code);
    });

    it('returns 401 AUTH_ERROR once the link has expired', async () => {
      const expiring = link();
      setSystemTime(new Date(Date.now() + 3600_000));

      const res = await get(expiring);

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        error: { code: 'AUTH_ERROR', message: 'photo link expired; request the album again' },
      });
    });

    it.each([
      ['a forged token', () => `/v1/intl/maimai/album/${PHOTO_ID}?token=forged`],
      [
        'a token for another photo',
        () =>
          photoLink('_t=abc', 'ffffffffffffffffffffffffffffffff').replace(
            'ffffffffffffffffffffffffffffffff',
            PHOTO_ID
          ),
      ],
    ])('returns 401 AUTH_ERROR for %s, before calling SEGA', async (_case, path) => {
      const res = await get(path());

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        error: { code: 'AUTH_ERROR', message: 'invalid photo link' },
      });
    });

    it('returns 422 VALIDATION_ERROR without a token, even with the cookie header', async () => {
      const res = await app.handle(
        new Request(`http://localhost/v1/intl/maimai/album/${PHOTO_ID}`, {
          headers: { 'x-maimai-cookie': '_t=abc; userId=1' },
        })
      );

      expect(res.status).toBe(422);
      expect(((await res.json()) as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    });

    it.each(['abc-123', 'abc_123', 'abc.jpg'])(
      'rejects photo id %s with 422 before calling SEGA',
      async (photoId) => {
        const res = await get(`/v1/intl/maimai/album/${photoId}?token=x`);

        expect(res.status).toBe(422);
        expect(((await res.json()) as ErrorBody).error.code).toBe('VALIDATION_ERROR');
      }
    );
  });
});
