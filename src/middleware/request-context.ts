import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../lib/logger';
import { startTimer } from '../lib/timer';

const HEADER = 'x-request-id';

/**
 * Attaches a request id + child logger to every request and writes one access
 * log line when the response finishes.
 */
export function requestContext(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header(HEADER);
  const id = incoming && incoming.length <= 128 ? incoming : randomUUID();

  req.id = id;
  req.log = logger.child({ requestId: id });
  res.setHeader(HEADER, id);

  const elapsed = startTimer();
  res.on('finish', () => {
    req.log.info(
      { method: req.method, path: req.originalUrl, status: res.statusCode, ip: req.ip, durationMs: elapsed() },
      'request completed',
    );
  });

  next();
}
