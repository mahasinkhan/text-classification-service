import type { Router } from 'express';
import type { LlmProvider } from '../../providers';
import { ClassificationController } from './classification.controller';
import { classificationRoutes } from './classification.routes';
import { ClassificationService, type ServiceOptions } from './classification.service';

export function createClassificationModule(provider: LlmProvider, options: ServiceOptions): Router {
  const service = new ClassificationService(provider, options);
  const controller = new ClassificationController(service);
  return classificationRoutes(controller);
}

export { ClassificationService, type ServiceOptions } from './classification.service';
export { CATEGORIES } from './classification.schema';
