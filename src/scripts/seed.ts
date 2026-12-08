import mongoose from 'mongoose';

import { connectToDatabase } from '../config/database';
import { seedTenant, type ResourceSeed, type UserSeed } from '../services/seed.service';

// Seeds demo data into the database at MONGODB_URI. Passwords come only from the environment:
//   SEED_STUDENT_PASSWORD (required) for "student-1", SEED_STAFF_PASSWORD (optional) for "staff-1".
//   SEED_TENANT_ID defaults to "tenant-a".

const DEMO_RESOURCES: readonly ResourceSeed[] = [
  { name: 'Study Room 101', type: 'ROOM', location: 'Snell Library', isAvailable: true },
  { name: '3D Printer', type: 'EQUIPMENT', location: 'Makerspace', isAvailable: true },
  { name: 'Chemistry Lab', type: 'LAB', location: 'Mugar Hall', isAvailable: false },
];

function demoUsers(): UserSeed[] {
  const studentPassword = process.env.SEED_STUDENT_PASSWORD;
  if (studentPassword === undefined || studentPassword === '') {
    throw new Error('Set SEED_STUDENT_PASSWORD (at least 12 characters) before seeding.');
  }
  const users: UserSeed[] = [{ username: 'student-1', role: 'student', password: studentPassword }];
  const staffPassword = process.env.SEED_STAFF_PASSWORD;
  if (staffPassword !== undefined && staffPassword !== '') {
    users.push({ username: 'staff-1', role: 'staff', password: staffPassword });
  }
  return users;
}

async function main(): Promise<void> {
  const users = demoUsers();
  const connection = await connectToDatabase();
  try {
    const summary = await seedTenant({
      tenantId: process.env.SEED_TENANT_ID ?? 'tenant-a',
      resources: DEMO_RESOURCES,
      users,
    });
    console.log(
      `Seeded database "${connection.connection.name}", tenant "${summary.tenantId}": ` +
        `${summary.resources} resources, users ${users.map((user) => user.username).join(', ')}.`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error: unknown): void => {
  console.error('Seeding failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
