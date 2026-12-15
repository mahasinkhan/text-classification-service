import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { UpstreamError } from '../src/lib/errors';
import type { LlmProvider } from '../src/providers';
import { MockProvider } from '../src/providers/mock.provider';

const serviceOptions = { timeoutMs: 1000, maxRetries: 0, temperature: 0, retryDelayMs: 1, batchConcurrency: 3 };
const app = createApp({ provider: new MockProvider(), service: serviceOptions });
const classify = (body: unknown) => request(app).post('/api/v1/classify').send(body as object);

describe('POST /api/v1/classify with { texts }', () => {
  it('classifies every text and keeps the original order', async () => {
    const texts = [
      'My order arrived broken and nobody has replied to my emails for a week.',
      'What are your delivery charges for Kolkata?',
      'Loved the new dashboard, it is so much faster. Thanks team!',
      'asdf qwerty 12345',
    ];
    const res = await classify({ texts });

    expect(res.status).toBe(200);
    expect(res.body.data.map((d: { index: number }) => d.index)).toEqual([0, 1, 2, 3]);
    expect(res.body.data.map((d: { category: string }) => d.category)).toEqual(['Complaint', 'Query', 'Feedback', 'Other']);
    expect(res.body.data[0]).toMatchObject({ status: 'ok', confidence: expect.any(Number), confidenceSource: 'certainty_mapping' });
    expect(res.body.meta).toMatchObject({ provider: 'mock', count: 4, succeeded: 4, failed: 0, requestId: expect.any(String) });
  });

  it('reports a failing item without failing the rest', async () => {
    const flaky: LlmProvider = {
      name: 'flaky',
      complete: async (req) => {
        if (req.user.includes('boom')) throw new UpstreamError('openai responded with 500', false, 502, { upstreamBody: 'secret' });
        return { text: JSON.stringify({ category: 'Query', certainty: 'high' }), model: 'flaky-1' };
      },
    };
    const res = await request(createApp({ provider: flaky, service: serviceOptions }))
      .post('/api/v1/classify')
      .send({ texts: ['Where is my parcel?', 'boom', 'Do you ship to Goa?'] });

    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ status: 'ok', category: 'Query' });
    expect(res.body.data[1]).toEqual({
      index: 1,
      status: 'error',
      error: { code: 'UPSTREAM_ERROR', message: 'openai responded with 500' },
    });
    expect(res.body.data[2]).toMatchObject({ status: 'ok' });
    expect(res.body.meta).toMatchObject({ succeeded: 2, failed: 1, model: 'flaky-1' });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });

  it('never runs more model calls at once than batchConcurrency', async () => {
    let active = 0;
    let peak = 0;
    const slow: LlmProvider = {
      name: 'slow',
      complete: async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 10));
        active--;
        return { text: JSON.stringify({ category: 'Other', certainty: 'low' }), model: 'slow-1' };
      },
    };
    const texts = Array.from({ length: 8 }, (_, i) => `message number ${i}`);
    const res = await request(createApp({ provider: slow, service: serviceOptions })).post('/api/v1/classify').send({ texts });

    expect(res.status).toBe(200);
    expect(peak).toBe(3);
  });

  it.each([
    [{ texts: [] }, 'texts', 'at least one item'],
    [{ texts: 'hello' }, 'texts', 'must be an array'],
    [{ texts: Array.from({ length: 21 }, () => 'hi') }, 'texts', 'at most 20 items'],
    [{ texts: ['fine', '   '] }, 'texts.1', 'text cannot be empty'],
    [{ texts: ['fine', 42] }, 'texts.1', 'text must be a string'],
  ])('rejects %j', async (body, field, message) => {
    const res = await classify(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0]).toMatchObject({ field, message: expect.stringContaining(message) });
  });

  it('rejects a body that mixes text and texts', async () => {
    const res = await classify({ text: 'one', texts: ['two'] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('accepts a full batch of long texts', async () => {
    const texts = Array.from({ length: 20 }, (_, i) => `${i} ${'x'.repeat(4990)}`);
    const res = await classify({ texts });
    expect(res.status).toBe(200);
    expect(res.body.meta.count).toBe(20);
  });
});
