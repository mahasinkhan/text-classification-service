import type { NextFunction, Request, Response } from 'express';
import { RateLimitError } from '../lib/errors';

export interface RateLimitOptions {
  /** Length of one window in ms. */
  windowMs: number;
  /** Units allowed per client per window. */
  max: number;
  now?: () => number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetInSec: number;
}

/** Stop tracking idle clients once this many are held in memory. */
const SWEEP_THRESHOLD = 10_000;

/**
 * Fixed-window limiter keyed by client. It counts AI calls rather than HTTP
 * requests - a batch of 10 texts uses 10 units - because the model calls are
 * what cost money. State is in memory, so the limit applies per process.
 */
export class FixedWindowLimiter {
  private readonly windows = new Map<string, { used: number; resetAt: number }>();
  private readonly now: () => number;

  constructor(private readonly options: RateLimitOptions) {
    this.now = options.now ?? Date.now;
  }

  take(key: string, cost = 1): RateLimitDecision {
    const now = this.now();
    let window = this.windows.get(key);

    if (!window || window.resetAt <= now) {
      if (this.windows.size >= SWEEP_THRESHOLD) this.sweep(now);
      window = { used: 0, resetAt: now + this.options.windowMs };
      this.windows.set(key, window);
    }

    // A rejected request does not use up any of the allowance.
    const allowed = window.used + cost <= this.options.max;
    if (allowed) window.used += cost;

    return {
      allowed,
      limit: this.options.max,
      remaining: Math.max(0, this.options.max - window.used),
      resetInSec: Math.max(1, Math.ceil((window.resetAt - now) / 1000)),
    };
  }

  private sweep(now: number) {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
  }
}

/**
 * Express middleware around the limiter. It runs after body validation so the
 * cost of a batch is known, and sets the IETF draft RateLimit-* headers on
 * every response plus Retry-After when the client is over the limit.
 */
export function rateLimit(limiter: FixedWindowLimiter, cost: (req: Request) => number = () => 1) {
  return (req: Request, res: Response, next: NextFunction) => {
    const decision = limiter.take(req.ip ?? req.socket.remoteAddress ?? 'unknown', cost(req));

    res.setHeader('RateLimit-Limit', String(decision.limit));
    res.setHeader('RateLimit-Remaining', String(decision.remaining));
    res.setHeader('RateLimit-Reset', String(decision.resetInSec));

    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.resetInSec));
      return next(new RateLimitError(decision.resetInSec));
    }
    next();
  };
}
