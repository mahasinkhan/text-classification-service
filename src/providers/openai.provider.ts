import { UpstreamError } from '../lib/errors';
import { postJson } from './http';
import type { CompletionRequest, CompletionResult, LlmProvider } from './llm-provider';

interface ChatCompletionResponse {
  model: string;
  choices?: Array<{
    message?: { content?: string | null };
    finish_reason?: string;
    logprobs?: { content?: Array<{ token: string; logprob: number }> | null } | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class OpenAIProvider implements LlmProvider {
  readonly name = 'openai';

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl = 'https://api.openai.com/v1',
  ) {}

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const data = await postJson<ChatCompletionResponse>(
      this.name,
      `${this.baseUrl}/chat/completions`,
      {
        model: this.model,
        temperature: req.temperature,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        ...(req.json ? { response_format: { type: 'json_object' } } : {}),
        ...(req.logprobs ? { logprobs: true } : {}),
      },
      { authorization: `Bearer ${this.apiKey}` },
      req.signal,
    );

    const choice = data.choices?.[0];
    const text = choice?.message?.content ?? '';
    if (!text) {
      throw new UpstreamError('openai returned an empty response', true, 502, {
        finishReason: choice?.finish_reason,
      });
    }

    return {
      text,
      model: data.model ?? this.model,
      usage: { inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens },
      tokens: choice?.logprobs?.content?.map((t) => ({ token: t.token, logprob: t.logprob })),
    };
  }
}
