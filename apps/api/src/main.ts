import * as fs from 'fs';
import * as path from 'path';

// Guarantee DATABASE_URL and environment variables are loaded across monorepo runners
for (const p of [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../../.env'), path.resolve(__dirname, '../../../.env')]) {
  try {
    if (fs.existsSync(p)) {
      const lines = fs.readFileSync(p, 'utf-8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
          const idx = trimmed.indexOf('=');
          const k = trimmed.slice(0, idx).trim();
          let v = trimmed.slice(idx + 1).trim();
          const isQuoted =
            (v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"));
          if (isQuoted) {
            v = v.slice(1, -1);
          } else {
            // Strip an inline comment from unquoted values, e.g.
            // PAYMENT_GATEWAY_MODE=sandbox # options: simulation | sandbox | live
            // must parse as "sandbox", not the whole line.
            const commentIdx = v.search(/\s#/);
            if (commentIdx >= 0) v = v.slice(0, commentIdx).trim();
          }
          if (!process.env[k]) process.env[k] = v;
        }
      }
    }
  } catch {
    // Ignore unreadable .env files; environment variables still apply.
  }
}

import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { join } from 'path';
import * as express from 'express';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { AppLogger } from './common/logger/logger.service';
import { Reflector } from '@nestjs/core';
import { RateLimitGuard } from './common/guards/rate-limit.guard';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { PrismaService } from './prisma/prisma.service';
import { missingTelebirrConfig, readTelebirrConfig } from './payments/providers/telebirr-h5.provider';

async function bootstrap() {
  // Security validation: fail startup if critical secrets are missing or using defaults
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret === 'campusflow-dev-jwt-secret' || jwtSecret === 'campusflow_prod_super_secret_min32chars') {
    throw new Error('JWT_SECRET must be set to a secure value (not default). Set it in .env or environment variables.');
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL must be set. Set it in .env or environment variables.');
  }
  // Check for known insecure default production passwords
  const insecureDefaults = ['campusflow_secure_prod_pwd', 'postgres', 'password', 'admin', 'changeme'];
  const hasInsecureDefault = insecureDefaults.some((defaultVal) =>
    dbUrl.toLowerCase().includes(defaultVal.toLowerCase()),
  );
  if (process.env.NODE_ENV === 'production' && hasInsecureDefault) {
    throw new Error(
      'DATABASE_URL uses an insecure default password in production. Set a secure password.',
    );
  }

  const jwtExpiration = process.env.JWT_EXPIRATION;
  if (!jwtExpiration) {
    console.warn('[WARN] JWT_EXPIRATION not set, using default 15 minutes');
  }

  // Verify.ET is required for production payment verification
  const verifyEtApiKey = process.env.VERIFY_ET_API_KEY;
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (nodeEnv === 'production' && !verifyEtApiKey) {
    throw new Error(
      'VERIFY_ET_API_KEY must be set in production. Get your API key from https://verify.et/',
    );
  } else if (!verifyEtApiKey) {
    console.warn(
      '[WARN] VERIFY_ET_API_KEY not set. Payment webhooks in simulation mode will skip third-party verification.',
    );
  }

  // SECURITY: payment gateway mode must be explicit and fail closed.
  // "simulation" skips BOTH webhook signature verification and Verify.ET
  // confirmation, so it must never run in production.
  const PAYMENT_GATEWAY_MODES = ['simulation', 'sandbox', 'live'];
  const gatewayMode = (process.env.PAYMENT_GATEWAY_MODE || 'simulation').trim().toLowerCase();
  if (!PAYMENT_GATEWAY_MODES.includes(gatewayMode)) {
    throw new Error(
      `PAYMENT_GATEWAY_MODE must be one of ${PAYMENT_GATEWAY_MODES.join(', ')} (got "${gatewayMode}").`,
    );
  }
  process.env.PAYMENT_GATEWAY_MODE = gatewayMode;
  if (nodeEnv === 'production') {
    if (gatewayMode === 'simulation') {
      throw new Error(
        'PAYMENT_GATEWAY_MODE=simulation is not allowed in production: it disables payment ' +
          'verification and would let anyone mark orders as paid. Use "live" (or "sandbox" for staging).',
      );
    }
    if (gatewayMode === 'live') {
      const missing = missingTelebirrConfig(readTelebirrConfig());
      if (missing.length > 0) {
        throw new Error(
          `PAYMENT_GATEWAY_MODE=live requires the Telebirr merchant configuration. Missing: ${missing.join(', ')}.`,
        );
      }
    } else {
      for (const secretName of ['TELEBIRR_APP_KEY', 'CBE_BIRR_API_KEY']) {
        const value = process.env[secretName];
        if (!value || !value.trim()) {
          throw new Error(
            `${secretName} must be set in production. Refusing to fall back to the public development key.`,
          );
        }
      }
    }
  }

  const app = await NestFactory.create(AppModule, {
    logger: new AppLogger(),
  });

  // Global rate limiting guard (enforced only on routes with @RateLimit() decorator)
  const reflector = app.get(Reflector);
  app.useGlobalGuards(new RateLimitGuard(reflector));
  app.useGlobalInterceptors(new RequestLoggingInterceptor());

  // Enable graceful shutdown hooks for socket and connection release
  app.enableShutdownHooks();

  // Behind the reverse proxy/load balancer (docker-compose), request.ip would
  // otherwise be the proxy address, collapsing every per-IP rate limit into a
  // single shared bucket.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  // Serve static uploads
  app.use('/uploads', express.static(join(process.cwd(), 'uploads')));

  // Global prefix
  app.setGlobalPrefix('api/v1');

  // Enable CORS with explicit origins (no wildcard with credentials)
  const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'];
  app.enableCors({
    origin: allowedOrigins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // Global Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Global Exception Filter for standardized error responses
  app.useGlobalFilters(new HttpExceptionFilter());

  // OpenAPI / Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle('CampusFlow REST API')
    .setDescription('Unified Campus Super-App API specification for Haramaya University pilot')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);
  app.getHttpAdapter().get('/api/docs-json', (req: any, res: any) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(document);
  });

  // Root redirect to Swagger docs and silent favicon handler
  app.getHttpAdapter().get('/', (req: any, res: any) => {
    res.redirect('/api/docs');
  });
  app.getHttpAdapter().get('/favicon.ico', (req: any, res: any) => {
    res.status(204).end();
  });

  // Base /api/v1 service health and discovery response
  app.getHttpAdapter().get('/api/v1', (req: any, res: any) => {
    res.json({
      name: 'CampusFlow REST API',
      version: '1.0.0',
      status: 'healthy',
      institution: 'Haramaya University (Main Campus, Bate)',
      timestamp: new Date().toISOString(),
      docs: '/api/docs',
      endpoints: {
        campuses: '/api/v1/campuses',
        businesses: '/api/v1/businesses',
        products: '/api/v1/products',
        orders: '/api/v1/orders',
        transport: '/api/v1/transport',
        housing: '/api/v1/housing',
        events: '/api/v1/events',
        learning: '/api/v1/learning',
        bookings: '/api/v1/bookings',
        wallet: '/api/v1/wallet',
        cafeteria: '/api/v1/cafeteria',
        student: '/api/v1/student',
        announcements: '/api/v1/announcements',
        notifications: '/api/v1/notifications',
      },
    });
  });

  // Dependency health probe used by the container HEALTHCHECK. Returns 503
  // when the database is unreachable so a broken deploy never reports healthy.
  const prisma = app.get(PrismaService);
  app.getHttpAdapter().get('/api/v1/health', async (req: any, res: any) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        database: 'up',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'degraded',
        database: 'down',
        timestamp: new Date().toISOString(),
      });
    }
  });

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`[API] CampusFlow API is running on: http://localhost:${port}/api/v1`);
  console.log(`[DOCS] Swagger Documentation available at: http://localhost:${port}/api/docs`);
}

bootstrap();
