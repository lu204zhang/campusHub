import request from 'supertest';

import { createApp } from '../../createApp';
import { seedTenant } from '../../services/seed.service';

const PASSWORD = 'a-long-test-password';
const FRONTEND = 'https://campushub-client.example.com';

const app = createApp({ allowedOrigins: [FRONTEND] });

beforeEach(async () => {
  await seedTenant({
    tenantId: 'tenant-a',
    resources: [
      { name: 'Study Room 101', type: 'ROOM', location: 'Snell Library', isAvailable: true },
    ],
    users: [{ username: 'student-1', role: 'student', password: PASSWORD }],
  });
});

function signIn(body: Record<string, unknown>, target = app): request.Test {
  return request(target).post('/api/v1/auth/login').send(body);
}

describe('POST /api/v1/auth/login', () => {
  it('returns 200 with a token that works on protected endpoints', async () => {
    const response = await signIn({
      tenantId: 'tenant-a',
      username: 'student-1',
      password: PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      user: { userId: 'student-1', tenantId: 'tenant-a', role: 'student' },
    });
    const body: unknown = response.body;
    const token = typeof body === 'object' && body !== null && 'token' in body ? body.token : '';
    const expiresAt =
      typeof body === 'object' && body !== null && 'expiresAt' in body ? body.expiresAt : '';
    expect(typeof token === 'string' && token.length > 0).toBe(true);
    expect(typeof expiresAt === 'string' && !Number.isNaN(Date.parse(expiresAt))).toBe(true);

    const resources = await request(app)
      .get('/api/v1/resources')
      .set('Authorization', `Bearer ${String(token)}`);
    expect(resources.status).toBe(200);
    expect(resources.body).toEqual([expect.objectContaining({ name: 'Study Room 101' })]);
  });

  it.each([
    [
      'a wrong password',
      { tenantId: 'tenant-a', username: 'student-1', password: 'wrong-password' },
    ],
    ['an unknown user', { tenantId: 'tenant-a', username: 'nobody', password: PASSWORD }],
  ])('returns the same 401 for %s', async (_label, body) => {
    const response = await signIn(body);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid tenant, username or password.',
    });
  });

  it.each([
    ['a missing password', { tenantId: 'tenant-a', username: 'student-1' }],
    ['an empty password', { tenantId: 'tenant-a', username: 'student-1', password: '' }],
    [
      'a password over 256 characters',
      { tenantId: 'tenant-a', username: 'student-1', password: 'x'.repeat(257) },
    ],
    [
      'a tenant ID that is not a plain identifier',
      { tenantId: 'tenant a', username: 'student-1', password: PASSWORD },
    ],
    [
      'a non-string username',
      { tenantId: 'tenant-a', username: ['student-1'], password: PASSWORD },
    ],
  ])('returns 400 for %s', async (_label, body) => {
    const response = await signIn(body);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_LOGIN_REQUEST' });
  });

  it('rejects a NoSQL operator in place of the password', async () => {
    const response = await signIn({
      tenantId: 'tenant-a',
      username: 'student-1',
      password: { $ne: '' },
    });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'DISALLOWED_INPUT' });
  });

  it('answers the browser preflight for the configured frontend', async () => {
    const response = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', FRONTEND)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(FRONTEND);
  });
});

describe('sign-in attempt limit', () => {
  it('returns 429 with Retry-After once an account exceeds its attempts', async () => {
    const limited = createApp({ loginRateLimit: { maxAttempts: 2, windowMs: 60_000 } });
    const attempt = { tenantId: 'tenant-a', username: 'student-1', password: 'wrong-password' };

    expect((await signIn(attempt, limited)).status).toBe(401);
    expect((await signIn(attempt, limited)).status).toBe(401);
    const blocked = await signIn({ ...attempt, password: PASSWORD }, limited);

    expect(blocked.status).toBe(429);
    expect(blocked.headers['retry-after']).toBe('60');
    expect(blocked.body).toMatchObject({ code: 'TOO_MANY_LOGIN_ATTEMPTS' });
  });

  it('counts each account separately', async () => {
    const limited = createApp({ loginRateLimit: { maxAttempts: 1, windowMs: 60_000 } });

    await signIn({ tenantId: 'tenant-a', username: 'someone-else', password: 'x' }, limited);
    const response = await signIn(
      { tenantId: 'tenant-a', username: 'student-1', password: PASSWORD },
      limited,
    );

    expect(response.status).toBe(200);
  });

  it('allows attempts again once the window has passed', async () => {
    let clock = 0;
    const limited = createApp({
      loginRateLimit: { maxAttempts: 1, windowMs: 1_000, now: () => clock },
    });
    const attempt = { tenantId: 'tenant-a', username: 'student-1', password: PASSWORD };

    expect((await signIn(attempt, limited)).status).toBe(200);
    expect((await signIn(attempt, limited)).status).toBe(429);
    clock = 1_000;

    expect((await signIn(attempt, limited)).status).toBe(200);
  });

  it('does not count malformed requests', async () => {
    const limited = createApp({ loginRateLimit: { maxAttempts: 1, windowMs: 60_000 } });

    expect((await signIn({ password: 'x' }, limited)).status).toBe(400);
    expect((await signIn({ password: 'x' }, limited)).status).toBe(400);
  });
});
