import { Injectable, LoggerService as NestLoggerService } from '@nestjs/common';
import { performance } from 'perf_hooks';

interface LogContext {
  userId?: string;
  requestId?: string;
  action?: string;
  resource?: string;
}

@Injectable()
export class AppLogger implements NestLoggerService {
  private context: LogContext = {};

  setContext(context: LogContext) {
    this.context = { ...this.context, ...context };
  }

  clearContext() {
    this.context = {};
  }

  private formatMessage(message: string, _meta?: any): string {
    const contextStr = Object.entries(this.context)
      .filter(([_, v]) => v !== undefined)
      .map(([k, v]) => `${k}=${v}`)
      .join(' ');
    return contextStr ? `[${contextStr}] ${message}` : message;
  }

  log(message: string, meta?: any) {
    console.log(JSON.stringify({
      level: 'info',
      message: this.formatMessage(message, meta),
      timestamp: new Date().toISOString(),
      ...meta,
    }));
  }

  error(message: string, trace?: string, meta?: any) {
    console.error(JSON.stringify({
      level: 'error',
      message: this.formatMessage(message, meta),
      timestamp: new Date().toISOString(),
      trace,
      ...meta,
    }));
  }

  warn(message: string, meta?: any) {
    console.warn(JSON.stringify({
      level: 'warn',
      message: this.formatMessage(message, meta),
      timestamp: new Date().toISOString(),
      ...meta,
    }));
  }

  debug(message: string, meta?: any) {
    if (process.env.NODE_ENV !== 'production') {
      console.debug(JSON.stringify({
        level: 'debug',
        message: this.formatMessage(message, meta),
        timestamp: new Date().toISOString(),
        ...meta,
      }));
    }
  }

  verbose(message: string, meta?: any) {
    if (process.env.NODE_ENV !== 'production') {
      console.log(JSON.stringify({
        level: 'verbose',
        message: this.formatMessage(message, meta),
        timestamp: new Date().toISOString(),
        ...meta,
      }));
    }
  }

  logPerformance(action: string, startTime: number, meta?: any) {
    const duration = performance.now() - startTime;
    this.log(`${action} completed`, { duration: `${duration.toFixed(2)}ms`, ...meta });
  }
}
