import type { Env } from '../config/env';
import { GeminiProvider } from './gemini.provider';
import type { LlmProvider } from './llm-provider';
import { MockProvider } from './mock.provider';
import { OpenAIProvider } from './openai.provider';

export function createProvider(cfg: Env): LlmProvider {
  switch (cfg.LLM_PROVIDER) {
    case 'gemini':
      return new GeminiProvider(cfg.GEMINI_API_KEY!, cfg.GEMINI_MODEL);
    case 'openai':
      return new OpenAIProvider(cfg.OPENAI_API_KEY!, cfg.OPENAI_MODEL);
    case 'mock':
      return new MockProvider();
  }
}

export type { LlmProvider } from './llm-provider';
