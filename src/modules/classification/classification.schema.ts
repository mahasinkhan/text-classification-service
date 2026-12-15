import { z } from 'zod';

export const CATEGORIES = ['Complaint', 'Query', 'Feedback', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const CERTAINTY = ['high', 'medium', 'low'] as const;
export type Certainty = (typeof CERTAINTY)[number];

export const MAX_TEXT_LENGTH = 5000;

export const classifyRequestSchema = z
  .object({
    text: z
      .string({ required_error: 'text is required', invalid_type_error: 'text must be a string' })
      .trim()
      .min(1, 'text cannot be empty')
      .max(MAX_TEXT_LENGTH, `text should be at most ${MAX_TEXT_LENGTH} characters`),
  })
  .strict();

export type ClassifyRequest = z.infer<typeof classifyRequestSchema>;

/** Case-insensitive match against the allowed values, so "complaint" or "QUERY" still parse. */
function caseInsensitiveEnum<T extends readonly [string, ...string[]]>(values: T) {
  return z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    const needle = v.trim().toLowerCase();
    return values.find((x) => x.toLowerCase() === needle) ?? v;
  }, z.enum(values));
}

/** What we accept back from the model. `certainty` and `reason` are optional so a terse answer still works. */
export const modelOutputSchema = z.object({
  category: caseInsensitiveEnum(CATEGORIES),
  certainty: caseInsensitiveEnum(CERTAINTY).optional().catch(undefined),
  reason: z.string().trim().max(300).optional().catch(undefined),
});

export type ModelOutput = z.infer<typeof modelOutputSchema>;
