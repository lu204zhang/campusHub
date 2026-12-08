import type { Express } from 'express';

import { connectToDatabase } from './config/database';
import { getAllowedOrigins, getJwtSecret, getPort } from './config/env';
import { createApp } from './createApp';

// Fail at startup, not on the first request, when security configuration is missing or invalid.
let allowedOrigins: string[] = [];
try {
  getJwtSecret();
  allowedOrigins = getAllowedOrigins();
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

console.log(
  allowedOrigins.length > 0
    ? `CORS allows: ${allowedOrigins.join(', ')}`
    : 'CORS: CLIENT_ORIGIN is not set, so only same-origin browser requests are allowed.',
);

const app: Express = createApp({ allowedOrigins });
const port: number = getPort();

connectToDatabase()
  .then((): void => {
    app.listen(port, (): void => {
      console.log(`CampusHub API listening on port ${port}`);
    });
  })
  .catch((error: unknown): void => {
    console.error('Failed to connect to MongoDB:', error);
    process.exit(1);
  });
