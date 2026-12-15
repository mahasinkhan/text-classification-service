import express, { type Express } from 'express';
import { errorHandler, notFound } from './middleware/error-handler';
import { FixedWindowLimiter, type RateLimitOptions } from './middleware/rate-limit';
import { requestContext } from './middleware/request-context';
import { DEMO_PAGE } from './modules/demo/demo.page';
import { CATEGORIES, type ServiceOptions, createClassificationModule } from './modules/classification';
import type { LlmProvider } from './providers';

export interface AppDeps {
  provider: LlmProvider;
  service: ServiceOptions;
  /** Per-client limit counted in AI calls. Leave out (or set max to 0) to turn it off. */
  rateLimit?: RateLimitOptions;
  /**
   * Number of reverse proxies in front of the app. 0 means the socket address
   * is the client, which stops anyone from dodging the rate limit with a fake
   * X-Forwarded-For header.
   */
  trustProxy?: number;
}

/** Big enough for a full batch (20 texts of up to 5000 characters). */
const BODY_LIMIT = '128kb';

export function createApp({ provider, service, rateLimit, trustProxy = 0 }: AppDeps): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy > 0 ? trustProxy : false);

  app.use(requestContext);
  app.use(express.json({ limit: BODY_LIMIT }));

  app.get('/', (_req, res) => {
    res.type('html').send(DEMO_PAGE);
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', provider: provider.name, categories: CATEGORIES, uptimeSec: Math.round(process.uptime()) });
  });

  const limiter = rateLimit && rateLimit.max > 0 ? new FixedWindowLimiter(rateLimit) : undefined;
  app.use('/api/v1/classify', createClassificationModule(provider, service, limiter));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
