import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { ValidationError } from '../lib/errors';

/** Pass a schema, or a function that picks one from the raw body. */
export const validateBody =
  (schema: ZodTypeAny | ((body: unknown) => ZodTypeAny)) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const chosen = typeof schema === 'function' ? schema(req.body) : schema;
    const result = chosen.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map((i) => ({
        field: i.path.join('.') || '(body)',
        message: i.message,
      }));
      return next(new ValidationError(details));
    }
    req.body = result.data;
    next();
  };
