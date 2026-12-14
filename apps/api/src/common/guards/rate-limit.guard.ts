import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../decorators/rate-limit.decorator';

interface RateLimitEntry {
  count: number;
  resetTime: number;
}

/**
 * In-memory rate limiter guard.
 *
 * Tracks requests per key (IP, user, or IP+user combination) within a sliding time window.
 * Suitable for single-instance deployments. For multi-instance production, replace with Redis-backed store.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly store = new Map<string, RateLimitEntry>();
  private lastSweep = 0;

  constructor(private readonly reflector: Reflector) {}

  /**
   * Drop expired buckets. Without this the map grows forever (one entry per
   * unique IP) since entries are otherwise only removed when the same key is
   * seen again.
   */
  private sweep(now: number) {
    if (now - this.lastSweep < 30_000 && this.store.size < 5_000) {
      return;
    }
    this.lastSweep = now;
    for (const [entryKey, entry] of this.store) {
      if (now > entry.resetTime) {
        this.store.delete(entryKey);
      }
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.get<RateLimitOptions>(
      RATE_LIMIT_KEY,
      context.getHandler(),
    );

    // No rate limit configured for this route
    if (!options) {
      return true;
    }

    const now = Date.now();
    this.sweep(now);

    const request = context.switchToHttp().getRequest();
    const key = this.generateKey(request, options.keyGenerator || 'ip');

    const entry = this.store.get(key);

    // Clean up expired entries
    if (entry && now > entry.resetTime) {
      this.store.delete(key);
    }

    const current = this.store.get(key);

    if (!current) {
      // First request in this window
      this.store.set(key, {
        count: 1,
        resetTime: now + options.windowSeconds * 1000,
      });
      return true;
    }

    if (current.count >= options.max) {
      throw new HttpException(
        {
          success: false,
          error: {
            message: 'Too many requests. Please try again later.',
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            timestamp: new Date().toISOString(),
            path: request.url,
            details: {
              limit: options.max,
              windowSeconds: options.windowSeconds,
              retryAfter: Math.ceil((current.resetTime - now) / 1000),
            },
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    current.count += 1;
    return true;
  }

  private generateKey(
    request: any,
    keyGenerator: 'ip' | 'user' | 'ip+user',
  ): string {
    const ip = request.ip || request.connection?.remoteAddress || 'unknown';

    if (keyGenerator === 'ip') {
      return `ip:${ip}`;
    }

    const user = request.user;
    if (keyGenerator === 'user' && user?.id) {
      return `user:${user.id}`;
    }

    if (keyGenerator === 'ip+user' && user?.id) {
      return `ip:${ip}:user:${user.id}`;
    }

    return `ip:${ip}`;
  }
}
