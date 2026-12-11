import { RateLimitGuard } from '../src/common/guards/rate-limit.guard';
import { Reflector } from '@nestjs/core';

describe('RateLimitGuard', () => {
  let guard: RateLimitGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RateLimitGuard(reflector);
    // Clear the internal store between tests
    (guard as any).store.clear();
  });

  describe('canActivate', () => {
    const mockContext = (options: any, user: any = null, ip: string = '127.0.0.1') => {
      const metaSpy = jest.spyOn(reflector, 'get');
      metaSpy.mockReturnValue(options);

      const request = {
        ip,
        connection: { remoteAddress: ip },
        url: '/test',
        user,
      };
      const context = {
        switchToHttp: () => ({
          getRequest: () => request,
        }),
        getHandler: () => ({}),
        getClass: () => ({}),
      } as any;

      return { context, metaSpy };
    };

    it('should allow request when no rate limit configured', () => {
      const { context } = mockContext(null);
      expect(guard.canActivate(context)).toBe(true);
    });

    it('should allow requests within the limit', () => {
      const options = { max: 3, windowSeconds: 60, keyGenerator: 'ip' as const };
      const { context } = mockContext(options);

      expect(guard.canActivate(context)).toBe(true);
      expect(guard.canActivate(context)).toBe(true);
      expect(guard.canActivate(context)).toBe(true);
    });

    it('should reject requests exceeding the limit', () => {
      const options = { max: 2, windowSeconds: 60, keyGenerator: 'ip' as const };
      const { context } = mockContext(options);

      expect(guard.canActivate(context)).toBe(true);
      expect(guard.canActivate(context)).toBe(true);
      expect(() => guard.canActivate(context)).toThrow(
        expect.objectContaining({ status: 429 }),
      );
    });

    it('should track different IPs separately', () => {
      const options = { max: 1, windowSeconds: 60, keyGenerator: 'ip' as const };

      const ctx1 = mockContext(options, null, '1.1.1.1');
      const ctx2 = mockContext(options, null, '2.2.2.2');

      expect(guard.canActivate(ctx1.context)).toBe(true);
      expect(() => guard.canActivate(ctx1.context)).toThrow();
      // Different IP should still be allowed
      expect(guard.canActivate(ctx2.context)).toBe(true);
    });

    it('should use user-based key when configured', () => {
      const options = { max: 1, windowSeconds: 60, keyGenerator: 'user' as const };

      const ctx1 = mockContext(options, { id: 'user-1' }, '1.1.1.1');
      const ctx2 = mockContext(options, { id: 'user-2' }, '1.1.1.1');

      expect(guard.canActivate(ctx1.context)).toBe(true);
      expect(() => guard.canActivate(ctx1.context)).toThrow();
      // Different user, same IP should still be allowed
      expect(guard.canActivate(ctx2.context)).toBe(true);
    });

    it('should reset counter after window expires', async () => {
      const options = { max: 1, windowSeconds: 1, keyGenerator: 'ip' as const };
      const { context } = mockContext(options);

      expect(guard.canActivate(context)).toBe(true);
      expect(() => guard.canActivate(context)).toThrow();

      // Wait for window to expire (1 second)
      await new Promise((resolve) => setTimeout(resolve, 1100));
      expect(guard.canActivate(context)).toBe(true);
    });
  });
});
