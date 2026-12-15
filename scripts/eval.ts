/**
 * Measures accuracy against the labelled messages in eval/dataset.json.
 *   pnpm dev                          (in one terminal, with a real provider)
 *   pnpm eval                         (in another)
 *   pnpm eval --min-accuracy=0.9      (exit code 1 below 90%, for CI)
 *   pnpm eval http://localhost:4000   (another server)
 * Re-run it after every prompt change and compare against the last result.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type EvalRow, computeMetrics } from './eval-metrics';

const CATEGORIES = ['Complaint', 'Query', 'Feedback', 'Other'] as const;
const BATCH_SIZE = 20;

interface Example {
  id: string;
  text: string;
  expected: string;
  note?: string;
}

interface BatchItem {
  index: number;
  status: 'ok' | 'error';
  category?: string;
  confidence?: number;
  error?: { code: string };
}

interface BatchResponse {
  data?: BatchItem[];
  meta?: { provider: string; model: string | null; promptVersion: string; cacheHits: number };
  error?: { code: string; message: string };
}

const args = process.argv.slice(2);
const baseUrl = args.find((a) => !a.startsWith('--')) ?? process.env.BASE_URL ?? 'http://localhost:3000';
const minArg = args.find((a) => a.startsWith('--min-accuracy='));
const minAccuracy = minArg ? Number(minArg.split('=')[1]) : undefined;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function postBatch(texts: string[]): Promise<BatchResponse> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${baseUrl}/api/v1/classify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texts }),
    });
    const body = (await res.json()) as BatchResponse;

    if (res.status === 429 && attempt <= 3) {
      const waitSec = Number(res.headers.get('retry-after') ?? '5');
      console.log(`Rate limited, waiting ${waitSec}s...`);
      await sleep(waitSec * 1000);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.error?.code ?? 'unknown'} ${body.error?.message ?? ''}`);
    return body;
  }
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const short = (s: string) => (s.length > 70 ? `${s.slice(0, 67)}...` : s);

async function main() {
  const dataset = JSON.parse(readFileSync(join(__dirname, '..', 'eval', 'dataset.json'), 'utf8')) as Example[];
  const rows: EvalRow[] = [];
  let meta: BatchResponse['meta'];
  let cacheHits = 0;
  const started = Date.now();

  for (let i = 0; i < dataset.length; i += BATCH_SIZE) {
    const chunk = dataset.slice(i, i + BATCH_SIZE);
    const body = await postBatch(chunk.map((e) => e.text));
    meta ??= body.meta;
    cacheHits += body.meta?.cacheHits ?? 0;

    chunk.forEach((example, j) => {
      const item = body.data?.[j];
      rows.push({
        id: example.id,
        text: example.text,
        expected: example.expected,
        predicted: item?.status === 'ok' ? (item.category ?? null) : null,
        confidence: item?.status === 'ok' ? (item.confidence ?? null) : null,
      });
    });
  }

  const m = computeMetrics(rows, CATEGORIES);
  const notes = new Map(dataset.map((e) => [e.id, e.note]));

  console.log(`\nProvider: ${meta?.provider} | model: ${meta?.model} | prompt: ${meta?.promptVersion}`);
  console.log(`Examples: ${m.total} | cache hits: ${cacheHits} | time: ${((Date.now() - started) / 1000).toFixed(1)}s`);
  console.log(`\nAccuracy: ${m.correct}/${m.total} (${pct(m.accuracy)})${m.errors ? ` | API errors: ${m.errors}` : ''}`);
  console.log(`Mean confidence - correct: ${m.meanConfidenceCorrect ?? '-'} | wrong: ${m.meanConfidenceWrong ?? '-'}\n`);

  console.table(
    m.perCategory.map((c) => ({
      category: c.category,
      support: c.support,
      precision: pct(c.precision),
      recall: pct(c.recall),
      f1: pct(c.f1),
    })),
  );

  console.log('Confusion matrix (rows = expected, columns = predicted):');
  console.table(m.confusion);

  if (m.misses.length) {
    console.log('Misses:');
    console.table(
      m.misses.map((r) => ({
        id: r.id,
        expected: r.expected,
        predicted: r.predicted ?? '(error)',
        confidence: r.confidence ?? '-',
        text: short(r.text),
        note: notes.get(r.id) ?? '',
      })),
    );
  } else {
    console.log('No misses.');
  }

  if (minAccuracy !== undefined && m.accuracy < minAccuracy) {
    console.error(`\nAccuracy ${pct(m.accuracy)} is below the required ${pct(minAccuracy)}.`);
    process.exit(1);
  }
}

main().catch((err: Error) => {
  console.error(`Eval failed against ${baseUrl}: ${err.message}${err.cause instanceof Error ? ` (${err.cause.message})` : ''}`);
  console.error('Is the server running? Start it with: pnpm dev');
  process.exit(1);
});
