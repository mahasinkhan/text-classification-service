import 'dotenv/config';
import { z } from 'zod';
import { BATCH_MAX_ITEMS } from '../modules/classification/classification.schema';

const schema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

    LLM_PROVIDER: z.enum(['gemini', 'openai', 'mock']).default('gemini'),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL: z.string().default('gpt-4o-mini'),

    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
    LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().min(0).default(60),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    CACHE_TTL_MS: z.coerce.number().int().min(0).default(300_000),
    CACHE_MAX_ENTRIES: z.coerce.number().int().positive().default(1000),

    BATCH_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(4),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.LLM_PROVIDER === 'gemini' && !cfg.GEMINI_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['GEMINI_API_KEY'], message: 'required when LLM_PROVIDER=gemini' });
    }
    if (cfg.LLM_PROVIDER === 'openai' && !cfg.OPENAI_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['OPENAI_API_KEY'], message: 'required when LLM_PROVIDER=openai' });
    }
    if (cfg.RATE_LIMIT_MAX > 0 && cfg.RATE_LIMIT_MAX < BATCH_MAX_ITEMS) {
      ctx.addIssue({
        code: 'custom',
        path: ['RATE_LIMIT_MAX'],
        message: `must be 0 (off) or at least ${BATCH_MAX_ITEMS}, otherwise a full batch could never pass`,
      });
    }
  });

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // Logger depends on config, so this is the one place we write to stderr directly.
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
