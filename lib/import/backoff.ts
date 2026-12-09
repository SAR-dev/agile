/** Retry helper that honours an upstream Retry-After header. */

/** Retry-After is either delta-seconds or an HTTP date. */
export function retryAfterMs(header: string | null | undefined, now = Date.now()): number | null {
  if (!header) return null;
  const value = header.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type RetryOptions = {
  attempts?: number;
  /** Only retry errors this predicate accepts (e.g. 429/5xx, not 401). */
  retryIf?: (error: unknown) => boolean;
  /** Pull a Retry-After delay out of an error (numeric header handled by retryAfterMs). */
  retryAfter?: (error: unknown) => number | null;
  baseMs?: number;
  maxMs?: number;
  /** Injectable for tests; defaults to setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  /** Injectable for deterministic tests; defaults to Math.random. */
  jitter?: () => number;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
};

/**
 * Runs `fn` until it succeeds or the attempts are used up. The delay is
 * Retry-After when the error provides one, otherwise exponential backoff with
 * jitter. The last error is rethrown.
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = options.attempts ?? 3;
  const sleep = options.sleep ?? defaultSleep;
  const jitter = options.jitter ?? Math.random;
  const baseMs = options.baseMs ?? 500;
  const maxMs = options.maxMs ?? 30_000;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      if (options.retryIf && !options.retryIf(error)) break;
      const fromHeader = options.retryAfter?.(error) ?? null;
      const exponential = Math.min(maxMs, baseMs * 2 ** (attempt - 1));
      const delayMs = fromHeader ?? Math.round(exponential * (1 + jitter() * 0.25));
      options.onRetry?.({ attempt, delayMs, error });
      await sleep(delayMs);
    }
  }
  throw lastError;
}
