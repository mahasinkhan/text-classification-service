import { UpstreamError } from '../lib/errors';
import { postJson } from './http';
import type { CompletionRequest, CompletionResult, LlmProvider } from './llm-provider';

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';
  private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
  ) {}

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const data = await postJson<GeminiResponse>(
      this.name,
      `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`,
      {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: [{ role: 'user', parts: [{ text: req.user }] }],
        generationConfig: {
          temperature: req.temperature,
          ...(req.json ? { responseMimeType: 'application/json' } : {}),
        },
      },
      { 'x-goog-api-key': this.apiKey },
      req.signal,
    );

    if (data.promptFeedback?.blockReason) {
      throw new UpstreamError(`gemini blocked the prompt (${data.promptFeedback.blockReason})`, false, 502);
    }

    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) {
      throw new UpstreamError('gemini returned an empty response', true, 502, {
        finishReason: data.candidates?.[0]?.finishReason,
      });
    }

    return {
      text,
      model: this.model,
      usage: {
        inputTokens: data.usageMetadata?.promptTokenCount,
        outputTokens: data.usageMetadata?.candidatesTokenCount,
      },
    };
  }
}
