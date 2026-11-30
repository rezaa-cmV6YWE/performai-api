import { Elysia, type ValidationError } from 'elysia';

import { GameError, MaintenanceError } from '@/lib/errors';
import { errorBody } from '@/modules/common/model';
import { requestLog } from '@/plugins/request-logger';

/**
 * Names each failing field and rule only. Elysia's default message embeds the submitted
 * values, i.e. the login password or every request header (cookies, authorization).
 */
function validationMessage(error: Readonly<ValidationError>): string {
  const issues = error.all.map((issue) => `${error.type} ${issue.path}: ${issue.message}`);
  return issues.length > 0 ? issues.join('; ') : `invalid ${error.type}`;
}

export const errorHandler = new Elysia({ name: 'error-handler' }).onError(
  { as: 'global' },
  ({ code, error, request, set, status }) => {
    if (error instanceof GameError) {
      requestLog(request).warn(
        { code: error.code, status: error.statusCode, err: error },
        error.message
      );
      if (error instanceof MaintenanceError && error.retryAfterSeconds !== undefined) {
        set.headers['retry-after'] = String(error.retryAfterSeconds);
      }
      return status(error.statusCode, errorBody(error.code, error.message));
    }

    switch (code) {
      case 'VALIDATION':
        return status(422, errorBody('VALIDATION_ERROR', validationMessage(error)));
      case 'NOT_FOUND':
        return status(404, errorBody('NOT_FOUND', 'route not found'));
      case 'PARSE':
        return status(400, errorBody('BAD_REQUEST', 'malformed request body'));
      default:
        requestLog(request).error({ err: error, code }, 'unhandled error');
        return status(500, errorBody('INTERNAL_ERROR', 'internal error'));
    }
  }
);
