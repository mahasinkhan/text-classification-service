import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      LLM_PROVIDER: 'mock',
      LOG_LEVEL: 'silent',
    },
  },
});
