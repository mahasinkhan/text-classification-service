import type { Router } from 'express';
import type { FixedWindowLimiter } from '../../middleware/rate-limit';
import type { LlmProvider } from '../../providers';
import { ClassificationController } from './classification.controller';
import { classificationRoutes } from './classification.routes';
import { ClassificationService, type ServiceOptions } from './classification.service';

export function createClassificationModule(
  provider: LlmProvider,
  options: ServiceOptions,
  limiter?: FixedWindowLimiter,
): Router {
  const service = new ClassificationService(provider, options);
  const controller = new ClassificationController(service);
  return classificationRoutes(controller, limiter);
}

export { ClassificationService, type ServiceOptions } from './classification.service';
export { BATCH_MAX_ITEMS, CATEGORIES } from './classification.schema';
