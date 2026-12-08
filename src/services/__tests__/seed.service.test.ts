import { ResourceModel } from '../../models/Resource.model';
import { UserModel } from '../../models/User.model';
import { login } from '../auth.service';
import { seedTenant, SeedValidationError, type TenantSeed } from '../seed.service';

function demoSeed(password = 'first-long-password'): TenantSeed {
  return {
    tenantId: 'tenant-a',
    resources: [
      { name: 'Study Room 101', type: 'ROOM', location: 'Snell Library', isAvailable: true },
      { name: 'Chemistry Lab', type: 'LAB', location: 'Mugar Hall', isAvailable: false },
    ],
    users: [{ username: 'student-1', role: 'student', password }],
  };
}

describe('seed.service', () => {
  it('creates the resources and users for the tenant', async () => {
    const summary = await seedTenant(demoSeed());

    expect(summary).toEqual({ tenantId: 'tenant-a', resources: 2, users: 1 });
    expect(await ResourceModel.countDocuments({ tenantId: 'tenant-a' })).toBe(2);
    const user = await UserModel.findOne({ tenantId: 'tenant-a', username: 'student-1' });
    expect(user?.role).toBe('student');
    expect(user?.passwordHash).toMatch(/^scrypt\$/);
    expect(user?.passwordHash).not.toContain('first-long-password');
  });

  it('is idempotent: running it again creates no duplicates', async () => {
    await seedTenant(demoSeed());
    await seedTenant(demoSeed());

    expect(await ResourceModel.countDocuments({ tenantId: 'tenant-a' })).toBe(2);
    expect(await UserModel.countDocuments({ tenantId: 'tenant-a' })).toBe(1);
  });

  it('resets a user password when run again with a new one', async () => {
    await seedTenant(demoSeed('first-long-password'));
    await seedTenant(demoSeed('second-long-password'));

    await expect(
      login({ tenantId: 'tenant-a', username: 'student-1', password: 'first-long-password' }),
    ).rejects.toThrow();
    await expect(
      login({ tenantId: 'tenant-a', username: 'student-1', password: 'second-long-password' }),
    ).resolves.toMatchObject({ user: { userId: 'student-1' } });
  });

  it.each<[string, TenantSeed]>([
    [
      'a password shorter than 12 characters',
      { ...demoSeed(), users: [{ username: 'u', role: 'student', password: 'short' }] },
    ],
    ['a tenant ID that is not a plain identifier', { ...demoSeed(), tenantId: 'tenant a' }],
    [
      'a username that is not a plain identifier',
      {
        ...demoSeed(),
        users: [{ username: 'bad name', role: 'student', password: 'a-long-password' }],
      },
    ],
  ])('rejects %s and writes nothing', async (_label, seed) => {
    await expect(seedTenant(seed)).rejects.toBeInstanceOf(SeedValidationError);
    expect(await UserModel.countDocuments()).toBe(0);
    expect(await ResourceModel.countDocuments()).toBe(0);
  });
});
