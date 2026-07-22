/**
 * src/lib/rate-limiter-util.ts
 *
 * Generic in-process rate limiter factory.
 *
 * Creates independent rate limit buckets per endpoint. Each bucket uses a
 * sliding window counted in seconds. Entries are pruned on every check so
 * the Map never grows unboundedly in long-running servers.
 *
 * Usage:
 *   const checkSchedulerRateLimit = createRateLimiter({
 *     windowSecs: 60,
 *     maxRequests: 3,
 *   });
 *
 *   const allowed = checkSchedulerRateLimit(key);
 *   if (!allowed) return NextResponse.json(..., { status: 429 });
 *
 * Note:
 *   This is an in-process store — resets on server restart and does not
 *   coordinate across multiple Node.js processes. For a single-server
 *   FYP deployment this is sufficient. For multi-instance deployments,
 *   replace the Map with a Redis-backed store.
 *
 *   The existing @/lib/rate-limiter (used by the login route) follows the
 *   same in-process pattern. This utility extends that approach to other
 *   endpoints without modifying the existing file.
 */

interface RateLimiterOptions {
  /** Length of the sliding window in seconds. */
  windowSecs:  number;
  /** Maximum number of requests allowed within the window. */
  maxRequests: number;
}

interface BucketEntry {
  /** Timestamps (ms) of requests within the current window. */
  timestamps: number[];
}

/**
 * Returns a rate-check function. Call it with a string key (e.g. IP address
 * or userId) and it returns true if the request is allowed, false if the
 * caller has exceeded the limit.
 */
export function createRateLimiter(
  options: RateLimiterOptions,
): (key: string) => boolean {
  const { windowSecs, maxRequests } = options;
  const windowMs = windowSecs * 1_000;
  const buckets  = new Map<string, BucketEntry>();

  return function check(key: string): boolean {
    const now   = Date.now();
    const entry = buckets.get(key) ?? { timestamps: [] };

    // Prune timestamps outside the current window
    entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);

    if (entry.timestamps.length >= maxRequests) {
      buckets.set(key, entry);
      return false;  // rate limit exceeded
    }

    entry.timestamps.push(now);
    buckets.set(key, entry);
    return true;  // request allowed
  };
}