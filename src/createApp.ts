import express, { type Express } from 'express';

import { getAllowedOrigins } from './config/env';
import { createCors } from './middleware/cors';
import { errorHandler } from './middleware/errorHandler';
import type { LoginRateLimitOptions } from './middleware/loginRateLimit';
import { sanitizeInput } from './middleware/sanitize';
import { createAuthRouter } from './routes/auth.routes';
import { healthRouter } from './routes/health.routes';
import { reservationRouter } from './routes/reservation.routes';
import { resourceRouter } from './routes/resource.routes';

interface CreateAppOptions {
  /** Origins allowed to call the API cross-origin; defaults to CLIENT_ORIGIN. */
  allowedOrigins?: readonly string[];
  /** Overrides the per-account sign-in attempt limit (10 per 15 minutes). */
  loginRateLimit?: LoginRateLimitOptions;
}

function createApp(options: CreateAppOptions = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(createCors(options.allowedOrigins ?? getAllowedOrigins()));
  app.use(express.json());
  app.use(sanitizeInput);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', createAuthRouter(options.loginRateLimit));
  app.use('/api/v1/reservations', reservationRouter);
  app.use('/api/v1/resources', resourceRouter);

  app.use(errorHandler);

  return app;
}

export { createApp, type CreateAppOptions };
