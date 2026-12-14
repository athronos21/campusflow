import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { randomUUID } from 'crypto';

interface MinimalRequest {
  method?: string;
  originalUrl?: string;
  url?: string;
  requestId?: string;
  user?: { id?: string };
}

/**
 * Emits one structured JSON line per request with a correlation id, duration
 * and (once the guards have run) the authenticated user. The previous logger
 * had a `setContext` API that was never called, so no line carried a
 * requestId or userId.
 */
@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<MinimalRequest>();
    const response = context.switchToHttp().getResponse<{ statusCode?: number }>();
    const requestId = randomUUID();
    // Also expose the id on the request for downstream logging/auditing.
    request.requestId = requestId;
    const startedAt = Date.now();

    return next.handle().pipe(
      finalize(() => {
        const line = {
          level: 'info',
          type: 'request',
          requestId,
          method: request.method,
          path: request.originalUrl ?? request.url,
          status: response.statusCode,
          durationMs: Date.now() - startedAt,
          userId: request.user?.id ?? null,
          timestamp: new Date().toISOString(),
        };
        // Single-line JSON keeps logs parseable by aggregators.
        console.log(JSON.stringify(line));
      }),
    );
  }
}