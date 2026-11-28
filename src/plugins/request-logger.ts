import { Elysia } from 'elysia';

import { type Logger, logger } from '@/lib/shared/logger';

interface RequestLogState {
  log: Logger;
  start: number;
}

const requestState = new WeakMap<Request, RequestLogState>();

/** Per-request child logger (carries `reqId`); falls back to the root logger. */
export function requestLog(request: Request): Logger {
  return requestState.get(request)?.log ?? logger;
}

/** Tags each request with an `x-request-id` and logs one line per completed request. */
export const requestLogger = new Elysia({ name: 'request-logger' })
  // onRequest is always global; passing `{ as }` here breaks Elysia's hook composition.
  .onRequest(({ request, set }) => {
    const reqId = crypto.randomUUID();
    set.headers['x-request-id'] = reqId;
    requestState.set(request, { log: logger.child({ reqId }), start: performance.now() });
  })
  .onAfterResponse({ as: 'global' }, ({ request, path, route, set }) => {
    const state = requestState.get(request);
    if (!state) return;
    state.log.info(
      {
        method: request.method,
        path,
        route,
        status: set.status,
        durationMs: Math.round(performance.now() - state.start),
      },
      'request completed'
    );
  });
