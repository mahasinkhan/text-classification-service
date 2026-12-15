import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { UpstreamError } from '../src/lib/errors';
import type { LlmProvider } from '../src/providers';
import { MockProvider } from '../src/providers/mock.provider';

const serviceOptions = { timeoutMs: 1000, maxRetries: 1, temperature: 0, retryDelayMs: 1 };
const app = createApp({ provider: new MockProvider(), service: serviceOptions });
const classify = (body: unknown) => request(app).post('/api/v1/classify').send(body as object);

describe('POST /api/v1/classify', () => {
  it.each([
    ['My order arrived broken and nobody has replied to my emails for a week.', 'Complaint'],
    ['What are your delivery charges for Kolkata?', 'Query'],
    ['Loved the new dashboard, it is so much faster. Thanks team!', 'Feedback'],
    ['asdf qwerty 12345', 'Other'],
  ])('classifies %j as %s', async (text, expected) => {
    const res = await classify({ text });

    expect(res.status).toBe(200);
    expect(res.body.data.category).toBe(expected);
    expect(res.body.data.confidence).toBeGreaterThan(0);
    expect(res.body.data.confidence).toBeLessThanOrEqual(1);
  });

  it('returns confidence source, reason and timing metadata', async () => {
    const res = await classify({ text: 'How do I reset my password?' });

    expect(res.body.data).toMatchObject({
      category: 'Query',
      confidenceSource: 'certainty_mapping',
      reason: expect.any(String),
    });
    expect(res.body.meta).toMatchObject({ provider: 'mock', attempts: 1, promptVersion: expect.any(String) });
    expect(res.body.meta.calls[0]).toMatchObject({ attempt: 1, outcome: 'success', durationMs: expect.any(Number) });
    expect(res.headers['x-request-id']).toBe(res.body.meta.requestId);
    expect(res.headers['x-ai-latency-ms']).toBeDefined();
  });

  it('honours an incoming x-request-id', async () => {
    const res = await request(app).post('/api/v1/classify').set('x-request-id', 'trace-42').send({ text: 'Is this in stock?' });
    expect(res.body.meta.requestId).toBe('trace-42');
  });

  it.each([
    [{}, 'text is required'],
    [{ text: '' }, 'text cannot be empty'],
    [{ text: '    ' }, 'text cannot be empty'],
    [{ text: 42 }, 'text must be a string'],
    [{ text: 'x'.repeat(5001) }, 'at most 5000'],
  ])('rejects %j', async (body, message) => {
    const res = await classify(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0]).toMatchObject({ field: expect.any(String), message: expect.stringContaining(message) });
  });

  it('rejects unknown fields', async () => {
    const res = await classify({ text: 'hello', category: 'Feedback' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/v1/classify').set('content-type', 'application/json').send('{"text": ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('maps provider failures to 502 without leaking internals', async () => {
    const failing: LlmProvider = {
      name: 'failing',
      complete: async () => {
        throw new UpstreamError('openai responded with 401', false, 502, { upstreamBody: 'secret detail' });
      },
    };
    const res = await request(createApp({ provider: failing, service: serviceOptions }))
      .post('/api/v1/classify')
      .send({ text: 'Where is my parcel?' });

    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('UPSTREAM_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/\n\s+at /);
    expect(JSON.stringify(res.body)).not.toContain('secret detail');
  });

  it('only exposes POST on the classify route', async () => {
    const res = await request(app).get('/api/v1/classify');
    expect(res.status).toBe(404);
  });
});

describe('GET /health', () => {
  it('reports status and the supported categories', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', categories: ['Complaint', 'Query', 'Feedback', 'Other'] });
  });
});

describe('GET /', () => {
  it('serves the try-it page', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('/api/v1/classify');
    expect(res.text).not.toContain('innerHTML');
  });
});
