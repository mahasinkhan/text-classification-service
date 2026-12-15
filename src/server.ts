import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { createProvider } from './providers';

const provider = createProvider(env);

const app = createApp({
  provider,
  service: {
    timeoutMs: env.LLM_TIMEOUT_MS,
    maxRetries: env.LLM_MAX_RETRIES,
    temperature: env.LLM_TEMPERATURE,
  },
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, provider: provider.name, env: env.NODE_ENV }, 'text-classification-service listening');
});

function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close(() => process.exit(0));
  // Don't hang forever on keep-alive sockets.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'unhandled promise rejection');
});
