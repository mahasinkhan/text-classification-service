import { Router } from 'express';
import { validateBody } from '../../middleware/validate';
import type { ClassificationController } from './classification.controller';
import { classifyRequestSchema } from './classification.schema';

export function classificationRoutes(controller: ClassificationController): Router {
  const router = Router();

  router.post('/', validateBody(classifyRequestSchema), controller.classify);

  return router;
}
