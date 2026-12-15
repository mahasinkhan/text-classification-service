export interface CompletionRequest {
  system: string;
  user: string;
  temperature?: number;
  /** Ask the provider for a JSON object back (both Gemini and OpenAI support a JSON mode). */
  json?: boolean;
  /** Request per-token log probabilities where the provider supports them. */
  logprobs?: boolean;
  signal?: AbortSignal;
}

export interface TokenLogprob {
  token: string;
  logprob: number;
}

export interface CompletionResult {
  text: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
  /** Only populated when logprobs were requested and the provider returned them. */
  tokens?: TokenLogprob[];
}

export interface LlmProvider {
  readonly name: string;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}
