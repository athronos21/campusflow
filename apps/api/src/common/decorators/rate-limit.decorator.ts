import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'rate_limit';

export interface RateLimitOptions {
  /** Maximum number of requests allowed in the window */
  max: number;
  /** Window duration in seconds */
  windowSeconds: number;
  /** Key generator function name (for custom key extraction) */
  keyGenerator?: 'ip' | 'user' | 'ip+user';
}

/**
 * Decorator to apply rate limiting to a route.
 * @example
 * @RateLimit({ max: 5, windowSeconds: 60, keyGenerator: 'ip' })
 */
export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_KEY, options);
