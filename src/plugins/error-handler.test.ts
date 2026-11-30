import { afterEach, beforeEach, describe, expect, it, type Mock, spyOn } from 'bun:test';

import { Elysia } from 'elysia';

import { AuthError, FetchError, GameError, MaintenanceError, ParseError } from '@/lib/errors';
import { logger } from '@/lib/shared/logger';
import { errorHandler } from '@/plugins/error-handler';

/** Minimal app whose only route throws `thrown`, behind the global error handler. */
async function respondTo(thrown: unknown) {
  const app = new Elysia().use(errorHandler).get('/boom', () => {
    throw thrown;
  });
  const res = await app.handle(new Request('http://localhost/boom'));
  return { res, body: (await res.json()) as unknown };
}

describe('errorHandler', () => {
  describe('GameError and its subclasses', () => {
    const cases: [string, GameError, number, string, string][] = [
      ['AuthError', new AuthError(), 401, 'AUTH_ERROR', 'authentication failed'],
      ['AuthError with a message', new AuthError('bad cookie'), 401, 'AUTH_ERROR', 'bad cookie'],
      [
        'FetchError',
        new FetchError('maimai returned 502', 502),
        502,
        'FETCH_ERROR',
        'maimai returned 502',
      ],
      ['ParseError', new ParseError('layout changed'), 500, 'PARSE_ERROR', 'layout changed'],
      [
        'plain GameError',
        new GameError('too many redirects', 'TOO_MANY_REDIRECTS'),
        500,
        'TOO_MANY_REDIRECTS',
        'too many redirects',
      ],
    ];

    it.each(cases)(
      '%s becomes its own status, code and message',
      async (_name, error, status, code, message) => {
        const { res, body } = await respondTo(error);
        expect(res.status).toBe(status);
        expect(body).toEqual({ error: { code, message } });
        expect(res.headers.has('retry-after')).toBe(false);
      }
    );

    it('sets Retry-After for a MaintenanceError with a known end', async () => {
      const { res, body } = await respondTo(new MaintenanceError('NET is under maintenance', 1800));
      expect(res.status).toBe(503);
      expect(res.headers.get('retry-after')).toBe('1800');
      expect(body).toEqual({ error: { code: 'MAINTENANCE', message: 'NET is under maintenance' } });
    });

    it('omits Retry-After for a MaintenanceError without a known end', async () => {
      const { res, body } = await respondTo(new MaintenanceError('NET is under maintenance'));
      expect(res.status).toBe(503);
      expect(res.headers.has('retry-after')).toBe(false);
      expect(body).toEqual({ error: { code: 'MAINTENANCE', message: 'NET is under maintenance' } });
    });
  });

  describe('unexpected errors', () => {
    it.each([
      ['an Error', new TypeError('connect ECONNREFUSED 10.0.0.5:443 token=secret')],
      ['a string', 'token=secret'],
      ['a plain object', { token: 'secret' }],
    ])('%s becomes a generic 500 INTERNAL_ERROR without its details', async (_name, thrown) => {
      const { res, body } = await respondTo(thrown);
      expect(res.status).toBe(500);
      expect(body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'internal error' } });
    });
  });

  describe('logging', () => {
    let warn: Mock<typeof logger.warn>;
    let error: Mock<typeof logger.error>;

    beforeEach(() => {
      warn = spyOn(logger, 'warn');
      error = spyOn(logger, 'error');
    });

    afterEach(() => {
      warn.mockRestore();
      error.mockRestore();
    });

    it('logs a GameError as a warning carrying its code and status', async () => {
      await respondTo(new AuthError('bad cookie'));
      expect(error).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]).toEqual([
        expect.objectContaining({ code: 'AUTH_ERROR', status: 401 }),
        'bad cookie',
      ]);
    });

    it('logs an unexpected error at error level with the original error', async () => {
      const boom = new Error('boom');
      await respondTo(boom);
      expect(warn).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0]).toEqual([
        expect.objectContaining({ err: boom }),
        'unhandled error',
      ]);
    });
  });
});
