import type { Logger } from 'pino';
import { UpstreamError } from '../../lib/errors';
import { sleep, startTimer } from '../../lib/timer';
import type { LlmProvider } from '../../providers';
import type { CompletionResult } from '../../providers/llm-provider';
import { PROMPT_VERSION, SYSTEM_PROMPT, buildUserPrompt } from './classification.prompt';
import { type Category, type ClassifyRequest, type ModelOutput, modelOutputSchema } from './classification.schema';
import { type ConfidenceSource, resolveConfidence } from './confidence';

export interface ServiceOptions {
  timeoutMs: number;
  maxRetries: number;
  temperature: number;
  /** Base delay for exponential backoff between attempts. */
  retryDelayMs?: number;
}

export interface AiCallTiming {
  attempt: number;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  outcome: 'success' | 'error';
  error?: string;
}

export interface Classification {
  category: Category;
  confidence: number;
  confidenceSource: ConfidenceSource;
  reason: string | null;
  meta: {
    provider: string;
    model: string;
    promptVersion: string;
    attempts: number;
    aiLatencyMs: number;
    calls: AiCallTiming[];
    usage?: CompletionResult['usage'];
  };
}

export class ClassificationService {
  private readonly retryDelayMs: number;

  constructor(
    private readonly provider: LlmProvider,
    private readonly options: ServiceOptions,
  ) {
    this.retryDelayMs = options.retryDelayMs ?? 400;
  }

  async classify(input: ClassifyRequest, log: Logger): Promise<Classification> {
    const user = buildUserPrompt(input);
    const calls: AiCallTiming[] = [];
    const totalAttempts = this.options.maxRetries + 1;

    for (let attempt = 1; attempt <= totalAttempts; attempt++) {
      const startedAt = new Date();
      const elapsed = startTimer();

      try {
        const completion = await this.provider.complete({
          system: SYSTEM_PROMPT,
          user,
          json: true,
          logprobs: true,
          temperature: this.options.temperature,
          signal: AbortSignal.timeout(this.options.timeoutMs),
        });
        const output = parseModelOutput(completion.text);
        const { confidence, source } = resolveConfidence(output.category, output.certainty, completion.tokens);

        const timing = record(calls, attempt, startedAt, elapsed(), 'success');
        log.info(
          { ai: { provider: this.provider.name, model: completion.model, ...timing }, category: output.category, confidence },
          'ai call completed',
        );

        return {
          category: output.category,
          confidence,
          confidenceSource: source,
          reason: output.reason ?? null,
          meta: {
            provider: this.provider.name,
            model: completion.model,
            promptVersion: PROMPT_VERSION,
            attempts: attempt,
            aiLatencyMs: round(calls.reduce((sum, c) => sum + c.durationMs, 0)),
            calls,
            usage: completion.usage,
          },
        };
      } catch (err) {
        const upstream = toUpstreamError(err);
        const timing = record(calls, attempt, startedAt, elapsed(), 'error', upstream.message);
        const willRetry = upstream.retryable && attempt < totalAttempts;

        log.warn({ ai: { provider: this.provider.name, ...timing }, willRetry }, 'ai call failed');

        if (!willRetry) throw upstream;
        await sleep(this.retryDelayMs * 2 ** (attempt - 1));
      }
    }

    // The loop either returns or throws; this keeps the compiler happy.
    throw new UpstreamError('AI classification failed', false);
  }
}

/**
 * JSON mode is not bulletproof across providers - some models still wrap the
 * object in a ```json fence or add a sentence around it - so we pull out the
 * outermost object before parsing.
 */
export function parseModelOutput(raw: string): ModelOutput {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new UpstreamError('AI response did not contain a JSON object', true);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new UpstreamError('AI response was not valid JSON', true);
  }

  const result = modelOutputSchema.safeParse(parsed);
  if (!result.success) {
    throw new UpstreamError('AI returned an unknown or missing category', true, 502, {
      issues: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    });
  }
  return result.data;
}

function record(
  calls: AiCallTiming[],
  attempt: number,
  startedAt: Date,
  durationMs: number,
  outcome: AiCallTiming['outcome'],
  error?: string,
): AiCallTiming {
  const timing: AiCallTiming = {
    attempt,
    startedAt: startedAt.toISOString(),
    endedAt: new Date().toISOString(),
    durationMs,
    outcome,
    ...(error ? { error } : {}),
  };
  calls.push(timing);
  return timing;
}

function toUpstreamError(err: unknown): UpstreamError {
  if (err instanceof UpstreamError) return err;
  if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return new UpstreamError('AI request timed out', true, 504);
  }
  return new UpstreamError('Unexpected error while calling the AI provider', false, 502, {
    cause: err instanceof Error ? err.message : String(err),
  });
}

const round = (n: number) => Math.round(n * 100) / 100;
