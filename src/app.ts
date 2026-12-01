import type { Express } from 'express';

import { connectToDatabase } from './config/database';
import { getJwtSecret, getPort } from './config/env';
import { createApp } from './createApp';

// Fail at startup, not on the first request, when JWT verification is not configured.
try {
  getJwtSecret();
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const app: Express = createApp();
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
