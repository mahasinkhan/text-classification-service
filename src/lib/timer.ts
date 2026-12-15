import { performance } from 'node:perf_hooks';

/** Starts a monotonic timer; call the returned function to get elapsed ms. */
export function startTimer(): () => number {
  const start = performance.now();
  return () => Math.round((performance.now() - start) * 100) / 100;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
