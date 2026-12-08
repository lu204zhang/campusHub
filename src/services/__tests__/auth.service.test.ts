import { jwtVerify } from 'jose';

import { getJwtSecret, JWT_AUDIENCE, JWT_ISSUER } from '../../config/env';
import { InvalidCredentialsError, login } from '../auth.service';
import { seedTenant } from '../seed.service';

const PASSWORD = 'a-long-test-password';

beforeEach(async () => {
  await seedTenant({
    tenantId: 'tenant-a',
    resources: [],
    users: [
      { username: 'student-1', role: 'student', password: PASSWORD },
      { username: 'staff-1', role: 'staff', password: PASSWORD },
    ],
  });
});

describe('auth.service login', () => {
  it('returns a token the API accepts, carrying the user, tenant and role', async () => {
    const session = await login({
      tenantId: 'tenant-a',
      username: 'student-1',
      password: PASSWORD,
    });

    const { payload } = await jwtVerify(session.token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    expect(payload).toMatchObject({ sub: 'student-1', tenantId: 'tenant-a', role: 'student' });
    expect(session.user).toEqual({ userId: 'student-1', tenantId: 'tenant-a', role: 'student' });
  });

  it('issues tokens that expire in one hour', async () => {
    const before = Date.now();

    const session = await login({
      tenantId: 'tenant-a',
      username: 'student-1',
      password: PASSWORD,
    });

    const lifetimeMs = new Date(session.expiresAt).getTime() - before;
    expect(lifetimeMs).toBeGreaterThan(59 * 60 * 1000);
    expect(lifetimeMs).toBeLessThanOrEqual(60 * 60 * 1000);
  });

  it('carries the staff role for staff accounts', async () => {
    const session = await login({ tenantId: 'tenant-a', username: 'staff-1', password: PASSWORD });

    expect(session.user.role).toBe('staff');
  });

  it.each([
    [
      'a wrong password',
      { tenantId: 'tenant-a', username: 'student-1', password: 'wrong-password' },
    ],
    ['an unknown user', { tenantId: 'tenant-a', username: 'nobody', password: PASSWORD }],
    [
      'the right user in another tenant',
      { tenantId: 'tenant-b', username: 'student-1', password: PASSWORD },
    ],
  ])('rejects %s with the same generic error', async (_label, request) => {
    await expect(login(request)).rejects.toThrow(InvalidCredentialsError);
    await expect(login(request)).rejects.toThrow('Invalid tenant, username or password.');
  });
});
