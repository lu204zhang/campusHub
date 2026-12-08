import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { getPort } from '../config/env';
import { createApp } from '../createApp';
import { ReservationModel } from '../models/Reservation.model';
import { seedTenant } from '../services/seed.service';

// In-memory test data only, so fixed defaults are acceptable here and nowhere else.
process.env.JWT_SECRET ??= 'e2e-only-jwt-secret-that-is-at-least-32-characters';
const E2E_USER_PASSWORD = process.env.E2E_USER_PASSWORD ?? 'e2e-only-password';

async function seedE2eData(): Promise<void> {
  // Same accounts and data the Playwright tests sign in with (see client/e2e/support/session.ts).
  await seedTenant({
    tenantId: 'tenant-a',
    resources: [
      { name: 'Study Room 101', type: 'ROOM', location: 'Snell Library', isAvailable: true },
      { name: '3D Printer', type: 'EQUIPMENT', location: 'Makerspace', isAvailable: true },
      { name: 'Chemistry Lab', type: 'LAB', location: 'Mugar Hall', isAvailable: false },
    ],
    users: [
      { username: 'student-1', role: 'student', password: E2E_USER_PASSWORD },
      { username: 'student-2', role: 'student', password: E2E_USER_PASSWORD },
    ],
  });
  // A second campus, so tests can check tenant isolation.
  await seedTenant({
    tenantId: 'tenant-b',
    resources: [
      { name: 'Other Tenant Room', type: 'ROOM', location: 'Elsewhere', isAvailable: true },
    ],
    users: [{ username: 'student-1', role: 'student', password: E2E_USER_PASSWORD }],
  });
}

async function startE2eServer(): Promise<void> {
  const mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await seedE2eData();

  // Every test signs in, so the per-account limit would otherwise trip during a full run.
  const app = createApp({ loginRateLimit: { maxAttempts: 10_000, windowMs: 60_000 } });
  // Test-only: lets each E2E scenario start with the seeded resources and no reservations.
  app.post('/__e2e__/reset', (_request, response, next): void => {
    ReservationModel.deleteMany({})
      .then((): void => {
        response.status(204).end();
      })
      .catch(next);
  });

  const port = getPort();
  const server = app.listen(port, (): void => {
    console.log(`CampusHub E2E API listening on port ${port} (in-memory MongoDB)`);
  });

  const shutdown = (): void => {
    server.close();
    mongoose
      .disconnect()
      .then(() => mongoServer.stop())
      .then(() => process.exit(0))
      .catch((error: unknown): void => {
        console.error('Failed to shut down the E2E server:', error);
        process.exit(1);
      });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startE2eServer().catch((error: unknown): void => {
  console.error('Failed to start the E2E server:', error);
  process.exit(1);
});
