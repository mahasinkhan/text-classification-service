import type { NextFunction, Request, Response } from 'express';
import { AppError, NotFoundError } from '../lib/errors';
import { logger } from '../lib/logger';

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new NotFoundError(`Route ${req.method} ${req.path} does not exist`));
}

// Express identifies error middleware by arity, so `next` has to stay in the signature.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const log = req.log ?? logger;

  // body-parser throws these for malformed JSON / oversized payloads
  if (isBodyParserError(err)) {
    return res.status(err.status).json({
      error: {
        code: err.type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
        message: err.type === 'entity.too.large' ? 'Request body is too large' : 'Request body is not valid JSON',
      },
      requestId: req.id,
    });
  }

  if (err instanceof AppError) {
    const level = err.statusCode >= 500 ? 'error' : 'warn';
    log[level]({ code: err.code, details: err.details }, err.message);
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details && err.statusCode < 500 ? { details: err.details } : {}) },
      requestId: req.id,
    });
  }

  log.error({ err }, 'unhandled error');
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side' },
    requestId: req.id,
  });
}

function isBodyParserError(err: unknown): err is { status: number; type: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    'status' in err &&
    typeof (err as { status: unknown }).status === 'number' &&
    ['entity.parse.failed', 'entity.too.large'].includes(String((err as { type: unknown }).type))
  );
}
