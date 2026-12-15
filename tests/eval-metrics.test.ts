import { describe, expect, it } from 'vitest';
import { computeMetrics } from '../scripts/eval-metrics';

const CATEGORIES = ['Complaint', 'Query'] as const;
const row = (expected: string, predicted: string | null, confidence: number | null = 0.9) => ({
  id: `${expected}-${predicted}`,
  text: 't',
  expected,
  predicted,
  confidence,
});

describe('computeMetrics', () => {
  it('computes accuracy, per-category scores, the confusion matrix and misses', () => {
    const m = computeMetrics(
      [row('Complaint', 'Complaint', 0.99), row('Complaint', 'Query', 0.65), row('Query', 'Query', 0.85), row('Query', null, null)],
      CATEGORIES,
    );

    expect(m).toMatchObject({ total: 4, correct: 2, errors: 1, accuracy: 0.5 });
    expect(m.perCategory).toEqual([
      { category: 'Complaint', support: 2, precision: 1, recall: 0.5, f1: 0.667 },
      { category: 'Query', support: 2, precision: 0.5, recall: 0.5, f1: 0.5 },
    ]);
    expect(m.confusion.Complaint).toEqual({ Complaint: 1, Query: 1, '(error)': 0 });
    expect(m.confusion.Query).toEqual({ Complaint: 0, Query: 1, '(error)': 1 });
    expect(m.meanConfidenceCorrect).toBe(0.92);
    expect(m.meanConfidenceWrong).toBe(0.65);
    expect(m.misses).toHaveLength(2);
  });

  it('handles an empty run', () => {
    expect(computeMetrics([], CATEGORIES)).toMatchObject({ total: 0, accuracy: 0, meanConfidenceCorrect: null });
  });
});
