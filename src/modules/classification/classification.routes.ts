import { type Request, Router } from 'express';
import { type FixedWindowLimiter, rateLimit } from '../../middleware/rate-limit';
import { validateBody } from '../../middleware/validate';
import type { ClassificationController } from './classification.controller';
import { classifyBatchRequestSchema, classifyRequestSchema, isBatchBody } from './classification.schema';

const pickSchema = (body: unknown) => (isBatchBody(body) ? classifyBatchRequestSchema : classifyRequestSchema);

/** One unit per AI call: a single text costs 1, a batch costs one per text. */
const costOf = (req: Request) => (isBatchBody(req.body) ? (req.body as { texts: unknown[] }).texts.length : 1);

export function classificationRoutes(controller: ClassificationController, limiter?: FixedWindowLimiter): Router {
  const router = Router();

  router.post('/', validateBody(pickSchema), ...(limiter ? [rateLimit(limiter, costOf)] : []), controller.classify);

  return router;
}
