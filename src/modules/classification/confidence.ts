import type { TokenLogprob } from '../../providers/llm-provider';
import type { Category, Certainty } from './classification.schema';

export type ConfidenceSource = 'logprobs' | 'certainty_mapping' | 'default';

/**
 * Fixed mapping from the model's self-reported certainty to a number. LLMs are
 * poorly calibrated when asked for a raw 0-1 score, and they tend to answer
 * 0.95 for almost everything, so we ask for a coarse label and map it here.
 */
export const CERTAINTY_SCORE: Record<Certainty, number> = {
  high: 0.92,
  medium: 0.75,
  low: 0.55,
};

/** Used when the model gives neither logprobs nor a certainty label. */
export const DEFAULT_CONFIDENCE = 0.6;

/**
 * Upper bound per certainty label, applied to the logprob score. At
 * temperature 0 a model puts ~99.99% on whatever label it picks, even for
 * "Hi", so the raw token probability only says how firmly the label was
 * chosen - not how ambiguous the text was. The model's own certainty label
 * captures the second part, and we never report 1.0.
 */
export const CERTAINTY_CEILING: Record<Certainty, number> = {
  high: 0.99,
  medium: 0.85,
  low: 0.65,
};

export function resolveConfidence(
  category: Category,
  certainty: Certainty | undefined,
  tokens: TokenLogprob[] | undefined,
): { confidence: number; source: ConfidenceSource } {
  const fromLogprobs = tokens?.length ? categoryProbability(category, tokens) : undefined;
  if (fromLogprobs !== undefined) {
    const ceiling = CERTAINTY_CEILING[certainty ?? 'high'];
    return { confidence: round(Math.min(fromLogprobs, ceiling)), source: 'logprobs' };
  }
  if (certainty) {
    return { confidence: CERTAINTY_SCORE[certainty], source: 'certainty_mapping' };
  }
  return { confidence: DEFAULT_CONFIDENCE, source: 'default' };
}

/**
 * Probability the model assigned to the category value it emitted, i.e. the
 * product of the probabilities of the tokens that spell it out after the
 * "category" key. Returns undefined if the tokens can't be lined up.
 */
export function categoryProbability(category: Category, tokens: TokenLogprob[]): number | undefined {
  const keyIdx = tokens.findIndex((t) => t.token.toLowerCase().includes('category'));
  if (keyIdx === -1) return undefined;

  const target = category.toLowerCase();
  let spelled = '';
  let logprob = 0;

  for (let i = keyIdx + 1; i < tokens.length; i++) {
    const piece = tokens[i]!.token.replace(/[\s":]/g, '').toLowerCase();
    if (!piece) continue;

    const next = spelled + piece;
    if (!target.startsWith(next) && !next.startsWith(target)) {
      return undefined;
    }

    spelled = next;
    logprob += tokens[i]!.logprob;
    if (spelled.length >= target.length) return Math.exp(logprob);
  }

  return undefined;
}

const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;
