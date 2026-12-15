import type { CompletionRequest, CompletionResult, LlmProvider } from './llm-provider';

/**
 * Keyword-based stand-in for a real model. It lets the API be exercised locally
 * and in tests without an API key, and returns the same JSON shape the prompt
 * asks real models for. It is deliberately simple - it is not the classifier.
 */
const RULES: Array<{ category: string; patterns: RegExp[] }> = [
  {
    category: 'Complaint',
    patterns: [
      /\b(broken|damaged|defective|faulty|terrible|awful|worst|unacceptable|disappointed|frustrat\w*|angry)\b/i,
      /\b(refund|overcharged|charged twice|not working|doesn'?t work|never arrived|still waiting|no response)\b/i,
      /\b(late|delayed|again|still)\b/i,
    ],
  },
  {
    category: 'Query',
    patterns: [/\?\s*$/m, /^(how|what|when|where|why|which|who|can|could|do|does|is|are|will)\b/im, /\b(wondering|want to know|could you tell)\b/i],
  },
  {
    category: 'Feedback',
    patterns: [
      /\b(love|great|excellent|amazing|helpful|thank(s| you)|appreciate|impressed)\b/i,
      /\b(suggest\w*|would be nice|it would help|feature request|recommend)\b/i,
    ],
  },
];

export class MockProvider implements LlmProvider {
  readonly name = 'mock';

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const text = /<text>\n([\s\S]*?)\n<\/text>/.exec(req.user)?.[1] ?? req.user;

    const scored = RULES.map((r) => ({
      category: r.category,
      hits: r.patterns.filter((p) => p.test(text)).length,
    })).sort((a, b) => b.hits - a.hits);

    const best = scored[0]!;
    const runnerUp = scored[1]!;
    const category = best.hits === 0 ? 'Other' : best.category;
    const certainty = best.hits === 0 ? 'medium' : best.hits - runnerUp.hits >= 2 ? 'high' : best.hits > runnerUp.hits ? 'medium' : 'low';

    return {
      model: 'mock-keywords-1',
      text: JSON.stringify({
        category,
        certainty,
        reason: best.hits === 0 ? 'No complaint, question or feedback signals found.' : `Matched ${best.hits} ${category.toLowerCase()} signal(s).`,
      }),
    };
  }
}
