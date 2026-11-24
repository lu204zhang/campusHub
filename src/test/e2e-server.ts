import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { getPort } from '../config/env';
import { createApp } from '../createApp';
import { ReservationModel } from '../models/Reservation.model';
import { ResourceModel, type IResource } from '../models/Resource.model';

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
