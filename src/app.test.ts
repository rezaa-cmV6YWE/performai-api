import { afterEach, describe, expect, it, mock, setSystemTime } from 'bun:test';

import { app } from '@/app';

describe('API routes and documentation', () => {
  describe('request ids', () => {
    it.each([
      ['/does-not-exist', 404],
      ['/docs/json', 200],
    ])('GET %s (%i) carries a generated x-request-id', async (path, expected) => {
      const res = await app.handle(new Request(`http://localhost${path}`));
      expect(res.status).toBe(expected);
      expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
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
    it('GET /docs/json returns valid OpenAPI JSON spec', async () => {
      const res = await app.handle(new Request('http://localhost/docs/json'));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('application/json');

      const text = await res.text();
      expect(text).toContain('openapi');
      expect(text).toContain('performai API');
      expect(text).toContain('/v1/{server}/maimai/login');
      expect(text).toContain('/v1/{server}/maimai/profile');
      expect(text).toContain('/v1/{server}/maimai/rating');
      expect(text).toContain('/v1/{server}/chunithm/login');
      expect(text).toContain('/v1/{server}/chunithm/profile');
      expect(text).toContain('/v1/{server}/chunithm/rating');
    });
  });

  describe('Scalar API reference endpoints', () => {
    it('GET /docs returns 200 HTML with Scalar UI reference', async () => {
      const res = await app.handle(new Request('http://localhost/docs'));
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
    });
  });

  describe('Route validation and not-implemented handlers', () => {
    it('POST /v1/intl/maimai/login fails on missing credentials', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/intl/maimai/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
      );
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('POST /v1/jp/maimai/login returns 501 NOT_IMPLEMENTED', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/jp/maimai/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ segaId: 'user', password: 'pwd' }),
        })
      );
      expect(res.status).toBe(501);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('NOT_IMPLEMENTED');
    });

    it('GET /v1/intl/maimai/profile fails on missing x-maimai-cookie header', async () => {
      const res = await app.handle(new Request('http://localhost/v1/intl/maimai/profile'));
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /v1/jp/maimai/profile returns 501 NOT_IMPLEMENTED', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/jp/maimai/profile', {
          headers: { 'x-maimai-cookie': 'dummy-cookie' },
        })
      );
      expect(res.status).toBe(501);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('NOT_IMPLEMENTED');
    });

    it('GET /v1/intl/maimai/rating fails on missing x-maimai-cookie header', async () => {
      const res = await app.handle(new Request('http://localhost/v1/intl/maimai/rating'));
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /v1/jp/maimai/rating returns 501 NOT_IMPLEMENTED', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/jp/maimai/rating', {
          headers: { 'x-maimai-cookie': 'dummy-cookie' },
        })
      );
      expect(res.status).toBe(501);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('NOT_IMPLEMENTED');
    });

    it('POST /v1/intl/chunithm/login fails on missing credentials', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/intl/chunithm/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        })
      );
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('POST /v1/jp/chunithm/login returns 422 for invalid server', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/jp/chunithm/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ segaId: 'user', password: 'pwd' }),
        })
      );
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /v1/intl/chunithm/profile fails on missing x-chunithm-cookie header', async () => {
      const res = await app.handle(new Request('http://localhost/v1/intl/chunithm/profile'));
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /v1/jp/chunithm/profile returns 422 for invalid server', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/jp/chunithm/profile', {
          headers: { 'x-chunithm-cookie': 'dummy-cookie' },
        })
      );
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /v1/intl/chunithm/rating fails on missing x-chunithm-cookie header', async () => {
      const res = await app.handle(new Request('http://localhost/v1/intl/chunithm/rating'));
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET /v1/jp/chunithm/rating returns 422 for invalid server', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/jp/chunithm/rating', {
          headers: { 'x-chunithm-cookie': 'dummy-cookie' },
        })
      );
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('GET unknown route returns 404 NOT_FOUND', async () => {
      const res = await app.handle(new Request('http://localhost/does-not-exist'));
      expect(res.status).toBe(404);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('NOT_FOUND');
    });

    it('POST /v1/intl/maimai/login returns 400 BAD_REQUEST on malformed JSON', async () => {
      const res = await app.handle(
        new Request('http://localhost/v1/intl/maimai/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{bad',
        })
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('BAD_REQUEST');
    });
  });

  describe('upstream maintenance', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
      setSystemTime();
    });

    it('GET /v1/intl/maimai/profile returns 503 MAINTENANCE with Retry-After', async () => {
      setSystemTime(new Date('2026-09-08T01:30:00+09:00'));
      globalThis.fetch = mock(
        async () => new Response('Sorry, servers are under maintenance.', { status: 503 })
      ) as unknown as typeof fetch;

      const res = await app.handle(
        new Request('http://localhost/v1/intl/maimai/profile', {
          headers: { 'x-maimai-cookie': '_t=abc; userId=1' },
        })
      );
      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('1800');
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe('MAINTENANCE');
      expect(body.error.message).toBe(
        'maimai DX NET is under scheduled maintenance (01:00-02:00 JST)'
      );
    });
  });
});
