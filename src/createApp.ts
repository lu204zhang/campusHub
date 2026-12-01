import express, { type Express } from 'express';

import { errorHandler } from './middleware/errorHandler';
import { sanitizeInput } from './middleware/sanitize';
import { healthRouter } from './routes/health.routes';
import { reservationRouter } from './routes/reservation.routes';
import { resourceRouter } from './routes/resource.routes';

function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json());
  app.use(sanitizeInput);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/reservations', reservationRouter);
  app.use('/api/v1/resources', resourceRouter);

  app.use(errorHandler);

  return app;
}

export { createApp };
