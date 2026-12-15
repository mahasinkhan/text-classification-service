/** Pure scoring helpers for scripts/eval.ts, kept separate so they can be unit tested. */

export interface EvalRow {
  id: string;
  text: string;
  expected: string;
  /** null when the API returned an error for this item. */
  predicted: string | null;
  confidence: number | null;
}

export interface CategoryScore {
  category: string;
  support: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface EvalMetrics {
  total: number;
  correct: number;
  errors: number;
  accuracy: number;
  perCategory: CategoryScore[];
  /** confusion[expected][predicted] = count; errors are counted under "(error)". */
  confusion: Record<string, Record<string, number>>;
  meanConfidenceCorrect: number | null;
  meanConfidenceWrong: number | null;
  misses: EvalRow[];
}

const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const mean = (xs: number[]) => (xs.length ? round3(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export function computeMetrics(rows: EvalRow[], categories: readonly string[]): EvalMetrics {
  const confusion: Record<string, Record<string, number>> = {};
  for (const expected of categories) {
    confusion[expected] = Object.fromEntries([...categories, '(error)'].map((c) => [c, 0]));
  }

  for (const row of rows) {
    const bucket = (confusion[row.expected] ??= {});
    const key = row.predicted ?? '(error)';
    bucket[key] = (bucket[key] ?? 0) + 1;
  }

  const perCategory = categories.map((category) => {
    const tp = rows.filter((r) => r.expected === category && r.predicted === category).length;
    const predicted = rows.filter((r) => r.predicted === category).length;
    const actual = rows.filter((r) => r.expected === category).length;
    const precision = ratio(tp, predicted);
    const recall = ratio(tp, actual);
    const f1 = ratio(2 * precision * recall, precision + recall);
    return { category, support: actual, precision: round3(precision), recall: round3(recall), f1: round3(f1) };
  });

  const correctRows = rows.filter((r) => r.predicted === r.expected);
  const wrongRows = rows.filter((r) => r.predicted !== null && r.predicted !== r.expected);

  return {
    total: rows.length,
    correct: correctRows.length,
    errors: rows.filter((r) => r.predicted === null).length,
    accuracy: round3(ratio(correctRows.length, rows.length)),
    perCategory,
    confusion,
    meanConfidenceCorrect: mean(correctRows.flatMap((r) => (r.confidence === null ? [] : [r.confidence]))),
    meanConfidenceWrong: mean(wrongRows.flatMap((r) => (r.confidence === null ? [] : [r.confidence]))),
    misses: rows.filter((r) => r.predicted !== r.expected),
  };
}
