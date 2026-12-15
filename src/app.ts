import express, { type Express } from 'express';
import { errorHandler, notFound } from './middleware/error-handler';
import { requestContext } from './middleware/request-context';
import { CATEGORIES, type ServiceOptions, createClassificationModule } from './modules/classification';
import type { LlmProvider } from './providers';

export interface AppDeps {
  provider: LlmProvider;
  service: ServiceOptions;
}

export function createApp({ provider, service }: AppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(requestContext);
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', provider: provider.name, categories: CATEGORIES, uptimeSec: Math.round(process.uptime()) });
  });

  app.use('/api/v1/classify', createClassificationModule(provider, service));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
