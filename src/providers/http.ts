import { UpstreamError } from '../lib/errors';

/**
 * Thin fetch wrapper shared by the HTTP-based providers. Normalises network
 * failures, timeouts and non-2xx responses into UpstreamError so the retry
 * logic upstream only has one error type to reason about.
 */
export async function postJson<T>(
  provider: string,
  url: string,
  body: unknown,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) {
      throw new UpstreamError(`${provider} request timed out`, true, 504);
    }
    throw new UpstreamError(`Could not reach ${provider}`, true, 502, { cause: (err as Error).message });
  }

  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    // 429 and 5xx are worth another attempt; 4xx usually means bad key / bad model name.
    const retryable = res.status === 429 || res.status >= 500;
    throw new UpstreamError(`${provider} responded with ${res.status}`, retryable, 502, {
      upstreamStatus: res.status,
      upstreamBody: raw.slice(0, 500),
    });
  }

  return (await res.json()) as T;
}
