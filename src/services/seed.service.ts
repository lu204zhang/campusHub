import { ResourceModel, type IResource } from '../models/Resource.model';
import { UserModel } from '../models/User.model';
import type { Role } from '../types/auth';
import { isSafeIdentifier } from '../utils/identifiers';
import { hashPassword } from '../utils/password';

const MIN_SEED_PASSWORD_LENGTH = 12;

type ResourceSeed = Pick<IResource, 'name' | 'type' | 'location' | 'isAvailable'>;

interface UserSeed {
  username: string;
  role: Role;
  password: string;
}

interface TenantSeed {
  tenantId: string;
  resources: readonly ResourceSeed[];
  users: readonly UserSeed[];
}

interface SeedSummary {
  tenantId: string;
  resources: number;
  users: number;
}

class SeedValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'SeedValidationError';
  }
}

function validateSeed(seed: TenantSeed): void {
  if (!isSafeIdentifier(seed.tenantId)) {
    throw new SeedValidationError(
      'The tenant ID may only contain letters, digits, "_" and "-" (up to 64 characters).',
    );
  }
  for (const [index, user] of seed.users.entries()) {
    if (!isSafeIdentifier(user.username)) {
      throw new SeedValidationError(
        `Username ${index + 1} may only contain letters, digits, "_" and "-" (up to 64 characters).`,
      );
    }
    if (user.password.length < MIN_SEED_PASSWORD_LENGTH) {
      throw new SeedValidationError(
        `The password for ${user.username} must be at least ${MIN_SEED_PASSWORD_LENGTH} characters.`,
      );
    }
  }
}

// Idempotent: resources are matched by name and users by username within the tenant, so running
// it again updates them (including resetting passwords) instead of creating duplicates.
async function seedTenant(seed: TenantSeed): Promise<SeedSummary> {
  validateSeed(seed);
  const { tenantId } = seed;

  for (const resource of seed.resources) {
    await ResourceModel.updateOne(
      { tenantId, name: resource.name },
      {
        $set: {
          type: resource.type,
          location: resource.location,
          isAvailable: resource.isAvailable,
        },
      },
      { upsert: true },
    );
  }

  for (const user of seed.users) {
    const passwordHash = await hashPassword(user.password);
    await UserModel.updateOne(
      { tenantId, username: user.username },
      { $set: { passwordHash, role: user.role } },
      { upsert: true },
    );
  }

  return { tenantId, resources: seed.resources.length, users: seed.users.length };
}

export {
  seedTenant,
  SeedValidationError,
  type ResourceSeed,
  type SeedSummary,
  type TenantSeed,
  type UserSeed,
};
