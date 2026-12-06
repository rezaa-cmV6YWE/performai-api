import { afterEach, beforeEach, describe, expect, it, type Mock, mock, spyOn } from 'bun:test';

import { Elysia } from 'elysia';

import { AuthError } from '@/lib/errors';
import { logger } from '@/lib/shared/logger';
import { errorHandler } from '@/plugins/error-handler';
import { requestLog, requestLogger } from '@/plugins/request-logger';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface LoggedId {
  loggedId: string;
}

type LogLine = [fields: Record<string, unknown>, message: string];

describe('requestLogger', () => {
  it('gives every response a distinct UUID that its own request logger also carries', async () => {
    const count = 3;
    const arrived = Array.from({ length: count }, () => Promise.withResolvers<void>());
    const release = Array.from({ length: count }, () => Promise.withResolvers<void>());
    const app = new Elysia().use(requestLogger).get('/ping/:n', async ({ request, params }) => {
      arrived[Number(params.n)].resolve();
      await release[Number(params.n)].promise;
      return { loggedId: String(requestLog(request).bindings().reqId) };
    });

    const pending = Array.from({ length: count }, (_, n) =>
      app.handle(new Request(`http://localhost/ping/${n}`))
    );
    // Every request is in flight before the first one finishes, and they finish in reverse.
    await Promise.all(arrived.map(({ promise }) => promise));
    for (let n = count - 1; n >= 0; n--) release[n].resolve();
    const responses = await Promise.all(pending);

    const headerIds = responses.map((res) => res.headers.get('x-request-id') ?? '');
    const loggedIds = await Promise.all(
      responses.map(async (res) => {
        const body = (await res.json()) as LoggedId;
        return body.loggedId;
      })
    );
    for (const id of headerIds) expect(id).toMatch(UUID_V4);
    expect(new Set(headerIds).size).toBe(count);
    expect(loggedIds).toEqual(headerIds);
  });

  describe('request completed line', () => {
    let info: Mock<(...line: LogLine) => void>;
    let child: Mock<typeof logger.child>;
    let completed: PromiseWithResolvers<LogLine>;

    beforeEach(() => {
      completed = Promise.withResolvers<LogLine>();
      info = mock((...line: LogLine) => completed.resolve(line));
      // Stand-in for the per-request child logger so the line can be observed.
      const fakeChild = { info, warn: mock(), error: mock() };
      child = spyOn(logger, 'child').mockImplementation(() => fakeChild as never);
    });

    afterEach(() => {
      child.mockRestore();
    });

    it('logs the method, path, route and status, never the query string or headers', async () => {
      const app = new Elysia().use(requestLogger).get('/ping', () => ({ ok: true }));

      const res = await app.handle(
        new Request('http://localhost/ping?token=secret-query', {
          headers: { 'x-maimai-cookie': '_t=secret-cookie', authorization: 'Bearer secret' },
        })
      );
      expect(res.status).toBe(200);

      const [fields, message] = await completed.promise;
      expect(message).toBe('request completed');
      expect(fields).toEqual({
        method: 'GET',
        path: '/ping',
        route: '/ping',
        status: 200,
        durationMs: expect.any(Number),
      });
      expect(info).toHaveBeenCalledTimes(1);
    });

    it('logs the status an error response was actually sent with', async () => {
      const app = new Elysia()
        .use(errorHandler)
        .use(requestLogger)
        .get('/secret', () => {
          throw new AuthError('session expired or invalid');
        });

      const res = await app.handle(new Request('http://localhost/secret'));
      expect(res.status).toBe(401);

      const [fields] = await completed.promise;
      expect(fields).toMatchObject({ method: 'GET', path: '/secret', status: 401 });
    });
  });
});
