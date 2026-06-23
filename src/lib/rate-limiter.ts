import { RateLimiterMemory } from 'rate-limiter-flexible';

// Login rate limiter: 5 attempts per 15 minutes
export const loginRateLimiter = new RateLimiterMemory({
  keyPrefix: 'login_fail',
  points: 5,
  duration: 15 * 60, // 15 minutes
});

// General API rate limiter: 100 requests per minute
export const apiRateLimiter = new RateLimiterMemory({
  keyPrefix: 'api_general',
  points: 100,
  duration: 60, // 1 minute
});

export async function checkLoginRateLimit(key: string): Promise<boolean> {
  try {
    await loginRateLimiter.consume(key);
    return true;
  } catch {
    return false;
  }
}

export async function checkApiRateLimit(key: string): Promise<boolean> {
  try {
    await apiRateLimiter.consume(key);
    return true;
  } catch {
    return false;
  }
}