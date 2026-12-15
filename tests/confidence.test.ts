import { describe, expect, it } from 'vitest';
import { CERTAINTY_CEILING, CERTAINTY_SCORE, categoryProbability, resolveConfidence } from '../src/modules/classification/confidence';

const tok = (token: string, p = 1) => ({ token, logprob: Math.log(p) });

describe('categoryProbability', () => {
  it('multiplies the probabilities of the tokens that spell the category', () => {
    const tokens = [tok('{"'), tok('category'), tok('":'), tok(' "'), tok('Fe', 0.9), tok('edback', 0.5), tok('"')];
    expect(categoryProbability('Feedback', tokens)).toBeCloseTo(0.45, 5);
  });

  it('handles a category emitted as one token', () => {
    expect(categoryProbability('Query', [tok('category'), tok('":"'), tok('Query', 0.7)])).toBeCloseTo(0.7, 5);
  });

  it('returns undefined when the tokens do not line up', () => {
    expect(categoryProbability('Query', [tok('category'), tok('":"'), tok('Other', 0.9)])).toBeUndefined();
    expect(categoryProbability('Query', [tok('Query', 0.9)])).toBeUndefined();
  });
});

describe('resolveConfidence', () => {
  it('uses the certainty mapping when there are no tokens', () => {
    expect(resolveConfidence('Other', 'low', undefined)).toEqual({ confidence: CERTAINTY_SCORE.low, source: 'certainty_mapping' });
  });

  it('never reports 1.0, even when the token probability is 1', () => {
    const { confidence, source } = resolveConfidence('Query', 'high', [tok('category'), tok('Query', 1)]);
    expect(source).toBe('logprobs');
    expect(confidence).toBe(CERTAINTY_CEILING.high);
  });

  it('caps a confident token probability by a low certainty label', () => {
    const { confidence } = resolveConfidence('Other', 'low', [tok('category'), tok('Other', 0.9999)]);
    expect(confidence).toBe(CERTAINTY_CEILING.low);
  });

  it('keeps a token probability that is already below the ceiling', () => {
    const { confidence } = resolveConfidence('Feedback', 'medium', [tok('category'), tok('Feedback', 0.7)]);
    expect(confidence).toBeCloseTo(0.7, 3);
  });
});
