import request from 'supertest';
import type { Express } from 'express';

import { createApp } from '../../createApp';
import { ReservationModel } from '../../models/Reservation.model';
import { ResourceModel } from '../../models/Resource.model';
import { bearer } from '../../test/tokens';

// Regression tests for the findings of the security audit (C1, H1-H4, M1-M2, L1-L4).

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const START = '2026-12-10T10:00:00.000Z';
const END = '2026-12-10T11:00:00.000Z';

const app: Express = createApp();

let owner: string;
let intruder: string;
let staff: string;

beforeAll(async () => {
  owner = await bearer({ tenantId: TENANT_A, userId: 'owner' });
  intruder = await bearer({ tenantId: TENANT_A, userId: 'intruder' });
  staff = await bearer({ tenantId: TENANT_A, userId: 'staff-1', role: 'staff' });
});

async function seedRoom(tenantId: string = TENANT_A): Promise<string> {
  const room = await ResourceModel.create({ tenantId, name: 'Room', type: 'ROOM', location: 'L' });
  return room._id.toString();
}

function book(authorization: string, body: Record<string, unknown>): request.Test {
  return request(app).post('/api/v1/reservations').set('Authorization', authorization).send(body);
}

async function bookAsOwner(resourceId: string): Promise<string> {
  const response = await book(owner, { resourceId, startTime: START, endTime: END });
  const body: unknown = response.body;
  if (typeof body !== 'object' || body === null || !('id' in body) || typeof body.id !== 'string') {
    throw new Error(`Expected a created reservation, got ${response.status}.`);
  }
  return body.id;
}

describe('C1: authentication', () => {
  const unauthenticatedCases: ReadonlyArray<[string, () => Promise<string>]> = [
    ['a non-Bearer scheme', () => Promise.resolve('Basic dXNlcjpwYXNz')],
    ['a malformed token', () => Promise.resolve('Bearer not-a-jwt')],
    [
      'a token signed with another secret',
      () =>
        bearer(
          { tenantId: TENANT_A, userId: 'owner' },
          { secret: new TextEncoder().encode('another-secret-that-is-32-chars-long!') },
        ),
    ],
    [
      'an expired token',
      () =>
        bearer(
          { tenantId: TENANT_A, userId: 'owner' },
          { expiresAt: Math.floor(Date.now() / 1000) - 60 },
        ),
    ],
    [
      'a token from another issuer',
      () => bearer({ tenantId: TENANT_A, userId: 'owner' }, { issuer: 'someone-else' }),
    ],
    [
      'a token for another audience',
      () => bearer({ tenantId: TENANT_A, userId: 'owner' }, { audience: 'another-api' }),
    ],
    [
      'a token whose tenant claim is not a plain identifier',
      () => bearer({ tenantId: 'tenant-a, tenant-b', userId: 'owner' }),
    ],
  ];

  it.each(unauthenticatedCases)('returns 401 for %s', async (_label, makeAuthorization) => {
    const response = await request(app)
      .get('/api/v1/resources')
      .set('Authorization', await makeAuthorization());

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('ignores an X-Tenant-Id header and uses the tenant from the token', async () => {
    await seedRoom(TENANT_A);
    await seedRoom(TENANT_B);

    const response = await request(app)
      .get('/api/v1/resources')
      .set('Authorization', owner)
      .set('X-Tenant-Id', TENANT_B);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([expect.objectContaining({ tenantId: TENANT_A })]);
  });

  it('returns 500 without detail when the server has no JWT secret configured', async () => {
    const savedSecret = process.env.JWT_SECRET;
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    delete process.env.JWT_SECRET;

    try {
      const response = await request(app).get('/api/v1/resources').set('Authorization', owner);

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
      });
    } finally {
      process.env.JWT_SECRET = savedSecret;
      consoleSpy.mockRestore();
    }
  });
});

describe('H1: cancellation IDOR', () => {
  it('returns 404 when a student cancels someone else reservation, and leaves it untouched', async () => {
    const reservationId = await bookAsOwner(await seedRoom());

    const response = await request(app)
      .patch(`/api/v1/reservations/${reservationId}/cancel`)
      .set('Authorization', intruder);

    expect(response.status).toBe(404);
    expect((await ReservationModel.findById(reservationId))?.status).toBe('PENDING');
  });

  it('lets the owner cancel their reservation', async () => {
    const reservationId = await bookAsOwner(await seedRoom());

    const response = await request(app)
      .patch(`/api/v1/reservations/${reservationId}/cancel`)
      .set('Authorization', owner);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'CANCELLED' });
  });

  it('lets staff cancel any reservation in their tenant', async () => {
    const reservationId = await bookAsOwner(await seedRoom());

    const response = await request(app)
      .patch(`/api/v1/reservations/${reservationId}/cancel`)
      .set('Authorization', staff);

    expect(response.status).toBe(200);
  });

  it('rejects a malformed reservation id with 400', async () => {
    const response = await request(app)
      .patch('/api/v1/reservations/not-an-id/cancel')
      .set('Authorization', owner);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});

describe('H2: role-based access to status changes', () => {
  it('returns 403 when a student tries to confirm, even their own reservation', async () => {
    const reservationId = await bookAsOwner(await seedRoom());

    const response = await request(app)
      .patch(`/api/v1/reservations/${reservationId}/status`)
      .set('Authorization', owner)
      .send({ status: 'CONFIRMED' });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      code: 'FORBIDDEN',
      message: 'This action requires the staff role.',
    });
    expect((await ReservationModel.findById(reservationId))?.status).toBe('PENDING');
  });
});

describe('H3: booking on behalf of others', () => {
  it('ignores a userId in the body and books for the caller', async () => {
    const response = await book(owner, {
      resourceId: await seedRoom(),
      userId: 'victim',
      startTime: START,
      endTime: END,
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ userId: 'owner' });
  });
});

describe('H4: reading other users reservations', () => {
  it('returns 403 when a student lists another user', async () => {
    await bookAsOwner(await seedRoom());

    const response = await request(app)
      .get('/api/v1/reservations/user/owner')
      .set('Authorization', intruder);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('lets staff list any user in their tenant', async () => {
    await bookAsOwner(await seedRoom());

    const response = await request(app)
      .get('/api/v1/reservations/user/owner')
      .set('Authorization', staff);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
  });

  it('returns 400 for a user id that is not a plain identifier', async () => {
    const response = await request(app)
      .get(`/api/v1/reservations/user/${encodeURIComponent('owner, someone')}`)
      .set('Authorization', staff);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'INVALID_USER_ID' });
  });
});

describe('M1: status transitions', () => {
  it('returns 409 instead of reviving a cancelled reservation into a rebooked slot', async () => {
    const resourceId = await seedRoom();
    const firstId = await bookAsOwner(resourceId);
    await request(app).patch(`/api/v1/reservations/${firstId}/cancel`).set('Authorization', owner);
    const second = await book(intruder, { resourceId, startTime: START, endTime: END });
    expect(second.status).toBe(201);

    const revive = await request(app)
      .patch(`/api/v1/reservations/${firstId}/status`)
      .set('Authorization', staff)
      .send({ status: 'CONFIRMED' });

    expect(revive.status).toBe(409);
    expect(revive.body).toMatchObject({ code: 'INVALID_STATUS_TRANSITION' });
    expect(
      await ReservationModel.countDocuments({ resourceId, status: { $ne: 'CANCELLED' } }),
    ).toBe(1);
  });
});

describe('M2: concurrent bookings', () => {
  it('creates exactly one of five simultaneous identical bookings', async () => {
    const resourceId = await seedRoom();
    const students = await Promise.all(
      Array.from({ length: 5 }, (_unused, index) =>
        bearer({ tenantId: TENANT_A, userId: `student-${index}` }),
      ),
    );

    const responses = await Promise.all(
      students.map((authorization) =>
        book(authorization, { resourceId, startTime: START, endTime: END }),
      ),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await ReservationModel.countDocuments({ resourceId })).toBe(1);
  });

  it('returns 503 with Retry-After while another booking holds the resource lock', async () => {
    const resourceId = await seedRoom();
    await ResourceModel.updateOne(
      { _id: resourceId },
      { $set: { bookingLock: { token: 'held', expiresAt: new Date(Date.now() + 60_000) } } },
    );

    const response = await book(owner, { resourceId, startTime: START, endTime: END });

    expect(response.status).toBe(503);
    expect(response.headers['retry-after']).toBe('1');
    expect(response.body).toMatchObject({ code: 'RESOURCE_BUSY' });
  });
});

describe('NoSQL injection and parameter pollution (sanitizeInput)', () => {
  const disallowedBodies: ReadonlyArray<[string, string]> = [
    [
      'an operator in place of a value',
      '{"resourceId":{"$ne":null},"startTime":"x","endTime":"y"}',
    ],
    ['an operator nested in an extra field', '{"filter":{"userId":{"$gt":""}}}'],
    ['an operator inside an array', '{"ids":[{"$where":"sleep(1000)"}]}'],
    ['a dotted key', '{"status.$":"CONFIRMED"}'],
    ['a __proto__ key', '{"__proto__":{"role":"staff"}}'],
    ['a constructor key', '{"constructor":{"prototype":{"role":"staff"}}}'],
    ['nesting deeper than 10 levels', `${'{"a":'.repeat(12)}1${'}'.repeat(12)}`],
  ];

  it.each(disallowedBodies)('returns 400 for %s', async (_label, rawJson) => {
    const response = await request(app)
      .post('/api/v1/reservations')
      .set('Authorization', owner)
      .set('Content-Type', 'application/json')
      .send(rawJson);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'DISALLOWED_INPUT' });
  });

  it('returns 400 for an operator key in the query string', async () => {
    const response = await request(app)
      .get('/api/v1/resources?$where=1')
      .set('Authorization', owner);

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'DISALLOWED_INPUT' });
  });

  it('still accepts a normal booking request', async () => {
    const response = await book(owner, {
      resourceId: await seedRoom(),
      startTime: START,
      endTime: END,
    });

    expect(response.status).toBe(201);
  });
});

describe('L1: request parsing errors', () => {
  it('returns 400 for malformed JSON without logging it as an unhandled error', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      const response = await request(app)
        .post('/api/v1/reservations')
        .set('Authorization', owner)
        .set('Content-Type', 'application/json')
        .send('{"resourceId":');

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        code: 'BAD_REQUEST',
        message: 'The request could not be processed.',
      });
      expect(consoleSpy).not.toHaveBeenCalled();
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('returns 413 for a body over the size limit', async () => {
    const response = await book(owner, { padding: 'x'.repeat(200_000) });

    expect(response.status).toBe(413);
    expect(response.body).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });
});

describe('L3: response headers', () => {
  it('does not advertise Express in X-Powered-By', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
