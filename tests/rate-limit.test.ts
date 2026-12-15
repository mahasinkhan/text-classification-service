import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { FixedWindowLimiter } from '../src/middleware/rate-limit';
import { MockProvider } from '../src/providers/mock.provider';

const serviceOptions = { timeoutMs: 1000, maxRetries: 0, temperature: 0, retryDelayMs: 1 };

describe('FixedWindowLimiter', () => {
  it('allows up to max units per window, then blocks until the window resets', () => {
    let now = 0;
    const limiter = new FixedWindowLimiter({ windowMs: 60_000, max: 3, now: () => now });

    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a')).toMatchObject({ allowed: true, remaining: 0 });
    expect(limiter.take('a')).toMatchObject({ allowed: false, remaining: 0, resetInSec: 60 });

    now = 59_000;
    expect(limiter.take('a')).toMatchObject({ allowed: false, resetInSec: 1 });

    now = 60_000;
    expect(limiter.take('a')).toMatchObject({ allowed: true, remaining: 2 });
  });

  it('keeps a separate allowance per client', () => {
    const limiter = new FixedWindowLimiter({ windowMs: 60_000, max: 1 });
    expect(limiter.take('a').allowed).toBe(true);
    expect(limiter.take('a').allowed).toBe(false);
    expect(limiter.take('b').allowed).toBe(true);
  });

  it('charges a weighted cost and does not consume anything for a rejected request', () => {
    const limiter = new FixedWindowLimiter({ windowMs: 60_000, max: 5 });
    expect(limiter.take('a', 4)).toMatchObject({ allowed: true, remaining: 1 });
    expect(limiter.take('a', 2)).toMatchObject({ allowed: false, remaining: 1 });
    expect(limiter.take('a', 1)).toMatchObject({ allowed: true, remaining: 0 });
  });
});

describe('rate limiting on POST /api/v1/classify', () => {
  const makeApp = (max: number) =>
    createApp({ provider: new MockProvider(), service: serviceOptions, rateLimit: { windowMs: 60_000, max } });

  it('returns 429 with Retry-After once the client is over the limit', async () => {
    const app = makeApp(2);
    const send = () => request(app).post('/api/v1/classify').send({ text: 'Is this in stock?' });

    const first = await send();
    expect(first.status).toBe(200);
    expect(first.headers['ratelimit-limit']).toBe('2');
    expect(first.headers['ratelimit-remaining']).toBe('1');

    expect((await send()).status).toBe(200);

    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(blocked.body.requestId).toBeDefined();
  });

  it('counts every text in a batch', async () => {
    const app = makeApp(3);

    const batch = await request(app).post('/api/v1/classify').send({ texts: ['Hi', 'Do you ship to Pune?'] });
    expect(batch.status).toBe(200);
    expect(batch.headers['ratelimit-remaining']).toBe('1');

    const tooBig = await request(app).post('/api/v1/classify').send({ texts: ['a b c', 'd e f'] });
    expect(tooBig.status).toBe(429);
  });

  it('does not charge requests that fail validation', async () => {
    const app = makeApp(1);
    expect((await request(app).post('/api/v1/classify').send({ text: '' })).status).toBe(400);
    expect((await request(app).post('/api/v1/classify').send({ text: 'Hello there' })).status).toBe(200);
  });

  it('is off when max is 0', async () => {
    const app = makeApp(0);
    for (let i = 0; i < 3; i++) {
      const res = await request(app).post('/api/v1/classify').send({ text: 'Hello there' });
      expect(res.status).toBe(200);
      expect(res.headers['ratelimit-limit']).toBeUndefined();
    }
  });

  it('ignores a spoofed X-Forwarded-For header when no proxy is trusted', async () => {
    const app = makeApp(1);
    const first = await request(app).post('/api/v1/classify').set('x-forwarded-for', '1.1.1.1').send({ text: 'Hello' });
    const second = await request(app).post('/api/v1/classify').set('x-forwarded-for', '2.2.2.2').send({ text: 'Hello' });
    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
  });
});
