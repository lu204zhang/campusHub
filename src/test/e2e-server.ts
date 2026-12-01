import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { getPort } from '../config/env';
import { createApp } from '../createApp';
import { ReservationModel } from '../models/Reservation.model';
import { ResourceModel, type IResource } from '../models/Resource.model';
import type { Role } from '../types/auth';
import { isSafeIdentifier } from '../utils/identifiers';
import { signAccessToken } from './tokens';

// In-memory test data only, so a fixed default secret is acceptable here and nowhere else.
process.env.JWT_SECRET ??= 'e2e-only-jwt-secret-that-is-at-least-32-characters';

type ResourceSeed = Pick<IResource, 'tenantId' | 'name' | 'type' | 'location' | 'isAvailable'>;

// The React client defaults to tenant-a; the tenant-b row lets E2E tests check isolation.
const E2E_RESOURCES: readonly ResourceSeed[] = [
  {
    tenantId: 'tenant-a',
    name: 'Study Room 101',
    type: 'ROOM',
    location: 'Snell Library',
    isAvailable: true,
  },
  {
    tenantId: 'tenant-a',
    name: '3D Printer',
    type: 'EQUIPMENT',
    location: 'Makerspace',
    isAvailable: true,
  },
  {
    tenantId: 'tenant-a',
    name: 'Chemistry Lab',
    type: 'LAB',
    location: 'Mugar Hall',
    isAvailable: false,
  },
  {
    tenantId: 'tenant-b',
    name: 'Other Tenant Room',
    type: 'ROOM',
    location: 'Elsewhere',
    isAvailable: true,
  },
];

async function startE2eServer(): Promise<void> {
  const mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await ResourceModel.insertMany(E2E_RESOURCES);

  const app = createApp();
  // Test-only: lets each E2E scenario start with the seeded resources and no reservations.
  app.post('/__e2e__/reset', (_request, response, next): void => {
    ReservationModel.deleteMany({})
      .then((): void => {
        response.status(204).end();
      })
      .catch(next);
  });

  // Test-only stand-in for an identity provider: the React client (VITE_DEV_AUTH=true) and the
  // Playwright tests exchange a tenant and user ID for a signed token. Under /api/v1 so Vite proxies it.
  app.post('/api/v1/__e2e__/token', (request, response, next): void => {
    const body: unknown = request.body;
    if (
      typeof body !== 'object' ||
      body === null ||
      !('tenantId' in body) ||
      !('userId' in body) ||
      !isSafeIdentifier(body.tenantId) ||
      !isSafeIdentifier(body.userId)
    ) {
      response.status(400).json({
        code: 'INVALID_TOKEN_REQUEST',
        message: 'tenantId and userId must be plain identifiers.',
      });
      return;
    }
    const role: Role = 'role' in body && body.role === 'staff' ? 'staff' : 'student';
    signAccessToken({ tenantId: body.tenantId, userId: body.userId, role }, { expiresAt: '1h' })
      .then((token): void => {
        response.status(200).json({ token });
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
