import { Types } from 'mongoose';

import { ReservationModel } from '../../models/Reservation.model';
import { ResourceModel, type ResourceType } from '../../models/Resource.model';
import type { AuthContext, Role } from '../../types/auth';
import type { NewReservation, Reservation } from '../../types/reservation';
import {
  cancelReservation,
  createReservation,
  listReservationsByUser,
  ReservationBusyError,
  ReservationConflictError,
  ReservationNotFoundError,
  ReservationTransitionError,
  ReservationValidationError,
  updateReservationStatus,
} from '../reservation.service';

const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const USER_ID = 'user-1';

interface ResourceFixture {
  tenantId: string;
  name: string;
  type: ResourceType;
  location: string;
}

async function createResource(overrides: Partial<ResourceFixture> = {}): Promise<string> {
  const resource = await ResourceModel.create({
    tenantId: TENANT_A,
    name: 'Study Room 101',
    type: 'ROOM',
    location: 'Snell Library',
    ...overrides,
  });
  return resource._id.toString();
}

interface BookingInput {
  userId: string;
  request: NewReservation;
}

function actorFor(tenantId: string, userId: string = USER_ID, role: Role = 'student'): AuthContext {
  return { tenantId, userId, role };
}

function buildRequest(
  resourceId: string,
  startTime: string,
  endTime: string,
  userId: string = USER_ID,
): BookingInput {
  return { userId, request: { resourceId, startTime, endTime } };
}

async function reserveAs(tenantId: string, input: BookingInput): Promise<Reservation> {
  return createReservation(actorFor(tenantId, input.userId), input.request);
}

describe('reservation.service', () => {
  describe('happy path', () => {
    it('creates a tenant-scoped resource that can be reserved', async () => {
      const resourceId = await createResource();

      const stored = await ResourceModel.findById(resourceId);

      expect(stored).not.toBeNull();
      expect(stored?.tenantId).toBe(TENANT_A);
      expect(stored?.isAvailable).toBe(true);
    });

    it('places a valid reservation as PENDING and returns ISO timestamps', async () => {
      const resourceId = await createResource();
      const request = buildRequest(
        resourceId,
        '2026-12-01T10:00:00.000Z',
        '2026-12-01T11:00:00.000Z',
      );

      const reservation = await reserveAs(TENANT_A, request);

      expect(reservation).toMatchObject({
        tenantId: TENANT_A,
        resourceId,
        userId: USER_ID,
        startTime: '2026-12-01T10:00:00.000Z',
        endTime: '2026-12-01T11:00:00.000Z',
        status: 'PENDING',
      });
      expect(Types.ObjectId.isValid(reservation.id)).toBe(true);
      expect(await ReservationModel.countDocuments({ tenantId: TENANT_A })).toBe(1);
    });

    it('cancels an existing reservation', async () => {
      const resourceId = await createResource();
      const created = await reserveAs(
        TENANT_A,
        buildRequest(resourceId, '2026-12-01T10:00:00.000Z', '2026-12-01T11:00:00.000Z'),
      );

      const cancelled = await cancelReservation(actorFor(TENANT_A), created.id);

      expect(cancelled.id).toBe(created.id);
      expect(cancelled.status).toBe('CANCELLED');
      const stored = await ReservationModel.findById(created.id);
      expect(stored?.status).toBe('CANCELLED');
    });

    it('frees the time window once the blocking reservation is cancelled', async () => {
      const resourceId = await createResource();
      const window = buildRequest(
        resourceId,
        '2026-12-01T10:00:00.000Z',
        '2026-12-01T11:00:00.000Z',
      );
      const first = await reserveAs(TENANT_A, window);
      await cancelReservation(actorFor(TENANT_A), first.id);

      const second = await reserveAs(TENANT_A, window);

      expect(second.status).toBe('PENDING');
      expect(second.id).not.toBe(first.id);
    });

    it('lists only the requesting tenant and user reservations, sorted by startTime', async () => {
      const resourceId = await createResource();
      await reserveAs(
        TENANT_A,
        buildRequest(resourceId, '2026-12-01T14:00:00.000Z', '2026-12-01T15:00:00.000Z'),
      );
      await reserveAs(
        TENANT_A,
        buildRequest(resourceId, '2026-12-01T09:00:00.000Z', '2026-12-01T10:00:00.000Z'),
      );
      await reserveAs(
        TENANT_A,
        buildRequest(resourceId, '2026-12-01T11:00:00.000Z', '2026-12-01T12:00:00.000Z', 'user-2'),
      );

      const reservations = await listReservationsByUser(TENANT_A, USER_ID);

      expect(reservations.map((reservation) => reservation.startTime)).toEqual([
        '2026-12-01T09:00:00.000Z',
        '2026-12-01T14:00:00.000Z',
      ]);
      expect(await listReservationsByUser(TENANT_B, USER_ID)).toEqual([]);
    });
  });

  describe('edge cases', () => {
    const EXISTING_START = '2026-12-01T10:00:00.000Z';
    const EXISTING_END = '2026-12-01T11:00:00.000Z';

    let resourceId: string;

    beforeEach(async () => {
      resourceId = await createResource();
      await reserveAs(TENANT_A, buildRequest(resourceId, EXISTING_START, EXISTING_END));
    });

    describe('double-booking', () => {
      it('rejects a reservation with exactly the same start and end times', async () => {
        await expect(
          reserveAs(TENANT_A, buildRequest(resourceId, EXISTING_START, EXISTING_END, 'user-2')),
        ).rejects.toBeInstanceOf(ReservationConflictError);
        expect(await ReservationModel.countDocuments({ resourceId })).toBe(1);
      });

      it('rejects a reservation that fully contains the existing one', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-01T09:00:00.000Z', '2026-12-01T12:00:00.000Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationConflictError);
      });

      it('rejects a reservation fully inside the existing one', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-01T10:15:00.000Z', '2026-12-01T10:45:00.000Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationConflictError);
      });

      it('allows the same window on the same resource id under a different tenant', async () => {
        const otherTenantResourceId = await createResource({ tenantId: TENANT_B });

        const reservation = await reserveAs(
          TENANT_B,
          buildRequest(otherTenantResourceId, EXISTING_START, EXISTING_END),
        );

        expect(reservation.tenantId).toBe(TENANT_B);
      });
    });

    describe('1 millisecond boundaries', () => {
      it('rejects a reservation that starts 1ms before the existing one ends', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-01T10:59:59.999Z', '2026-12-01T12:00:00.000Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationConflictError);
      });

      it('rejects a reservation that ends 1ms after the existing one starts', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-01T09:00:00.000Z', '2026-12-01T10:00:00.001Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationConflictError);
      });

      it('allows a back-to-back reservation that starts exactly when the existing one ends', async () => {
        const reservation = await reserveAs(
          TENANT_A,
          buildRequest(resourceId, EXISTING_END, '2026-12-01T12:00:00.000Z'),
        );

        expect(reservation.startTime).toBe(EXISTING_END);
      });

      it('allows a back-to-back reservation that ends exactly when the existing one starts', async () => {
        const reservation = await reserveAs(
          TENANT_A,
          buildRequest(resourceId, '2026-12-01T09:00:00.000Z', EXISTING_START),
        );

        expect(reservation.endTime).toBe(EXISTING_START);
      });

      it('allows a reservation that starts 1ms after the existing one ends', async () => {
        const reservation = await reserveAs(
          TENANT_A,
          buildRequest(resourceId, '2026-12-01T11:00:00.001Z', '2026-12-01T12:00:00.000Z'),
        );

        expect(reservation.startTime).toBe('2026-12-01T11:00:00.001Z');
      });
    });

    describe('invalid time ranges', () => {
      it('rejects a reservation where endTime is before startTime', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-02T11:00:00.000Z', '2026-12-02T10:00:00.000Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationValidationError);
        expect(await ReservationModel.countDocuments({ resourceId })).toBe(1);
      });

      it('rejects a zero-length reservation where endTime equals startTime', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-02T10:00:00.000Z', '2026-12-02T10:00:00.000Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });

      it('rejects a reservation whose times are not parseable dates', async () => {
        await expect(
          reserveAs(TENANT_A, buildRequest(resourceId, 'not-a-date', 'also-not-a-date')),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });
    });

    describe('resource lookups', () => {
      it('rejects a well-formed resourceId that does not exist', async () => {
        const missingResourceId = new Types.ObjectId().toString();

        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(missingResourceId, '2026-12-02T10:00:00.000Z', '2026-12-02T11:00:00.000Z'),
          ),
        ).rejects.toThrow(`Resource ${missingResourceId} was not found for this tenant.`);
      });

      it('rejects a malformed resourceId before querying', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(
              'not-an-object-id',
              '2026-12-02T10:00:00.000Z',
              '2026-12-02T11:00:00.000Z',
            ),
          ),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });

      it('treats another tenant resource as non-existent', async () => {
        await expect(
          reserveAs(
            TENANT_B,
            buildRequest(resourceId, '2026-12-02T10:00:00.000Z', '2026-12-02T11:00:00.000Z'),
          ),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });
    });

    describe('cancellation', () => {
      it('throws not-found when cancelling a reservation id that does not exist', async () => {
        await expect(
          cancelReservation(actorFor(TENANT_A), new Types.ObjectId().toString()),
        ).rejects.toBeInstanceOf(ReservationNotFoundError);
      });

      it('throws a validation error when cancelling a malformed reservation id', async () => {
        await expect(
          cancelReservation(actorFor(TENANT_A), 'not-an-object-id'),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });

      it('does not let another tenant cancel the reservation', async () => {
        const [existing] = await listReservationsByUser(TENANT_A, USER_ID);
        if (existing === undefined) {
          throw new Error('Expected the beforeEach reservation to exist.');
        }

        await expect(cancelReservation(actorFor(TENANT_B), existing.id)).rejects.toBeInstanceOf(
          ReservationNotFoundError,
        );
        const stored = await ReservationModel.findById(existing.id);
        expect(stored?.status).toBe('PENDING');
      });
    });
  });

  describe('security fixes', () => {
    const START = '2026-12-05T10:00:00.000Z';
    const END = '2026-12-05T11:00:00.000Z';

    let resourceId: string;

    beforeEach(async () => {
      resourceId = await createResource();
    });

    describe('ownership', () => {
      it('records the caller as the owner, whatever the request says', async () => {
        const reservation = await createReservation(actorFor(TENANT_A, 'owner'), {
          resourceId,
          startTime: START,
          endTime: END,
        });

        expect(reservation.userId).toBe('owner');
      });

      it('does not let another student cancel the reservation', async () => {
        const owned = await reserveAs(TENANT_A, buildRequest(resourceId, START, END, 'owner'));

        await expect(
          cancelReservation(actorFor(TENANT_A, 'intruder'), owned.id),
        ).rejects.toBeInstanceOf(ReservationNotFoundError);
        expect((await ReservationModel.findById(owned.id))?.status).toBe('PENDING');
      });

      it('lets staff cancel any reservation in their tenant', async () => {
        const owned = await reserveAs(TENANT_A, buildRequest(resourceId, START, END, 'owner'));

        const cancelled = await cancelReservation(actorFor(TENANT_A, 'staff-1', 'staff'), owned.id);

        expect(cancelled.status).toBe('CANCELLED');
      });
    });

    describe('status transitions', () => {
      it('confirms a pending reservation', async () => {
        const created = await reserveAs(TENANT_A, buildRequest(resourceId, START, END));

        const confirmed = await updateReservationStatus(TENANT_A, created.id, 'CONFIRMED');

        expect(confirmed.status).toBe('CONFIRMED');
      });

      it('never revives a cancelled reservation into a slot that was booked again', async () => {
        const first = await reserveAs(TENANT_A, buildRequest(resourceId, START, END, 'a'));
        await cancelReservation(actorFor(TENANT_A, 'a'), first.id);
        await reserveAs(TENANT_A, buildRequest(resourceId, START, END, 'b'));

        await expect(
          updateReservationStatus(TENANT_A, first.id, 'CONFIRMED'),
        ).rejects.toBeInstanceOf(ReservationTransitionError);
        expect(
          await ReservationModel.countDocuments({ resourceId, status: { $ne: 'CANCELLED' } }),
        ).toBe(1);
      });

      it('rejects cancelling a reservation twice', async () => {
        const created = await reserveAs(TENANT_A, buildRequest(resourceId, START, END));
        await cancelReservation(actorFor(TENANT_A), created.id);

        await expect(cancelReservation(actorFor(TENANT_A), created.id)).rejects.toBeInstanceOf(
          ReservationTransitionError,
        );
      });

      it('rejects a malformed reservation id for status updates', async () => {
        await expect(
          updateReservationStatus(TENANT_A, 'aaaaaaaaaaaa', 'CONFIRMED'),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });
    });

    describe('concurrent booking', () => {
      it('accepts exactly one of several simultaneous identical bookings', async () => {
        const results = await Promise.allSettled(
          Array.from({ length: 5 }, (_unused, index) =>
            reserveAs(TENANT_A, buildRequest(resourceId, START, END, `student-${index}`)),
          ),
        );

        expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
        const rejections = results.filter((result) => result.status === 'rejected');
        expect(rejections).toHaveLength(4);
        for (const rejection of rejections) {
          expect(rejection.reason).toBeInstanceOf(ReservationConflictError);
        }
        expect(await ReservationModel.countDocuments({ resourceId })).toBe(1);
      });

      it('releases the booking lock after a successful booking', async () => {
        await reserveAs(TENANT_A, buildRequest(resourceId, START, END));

        expect((await ResourceModel.findById(resourceId))?.bookingLock).toBeUndefined();
      });

      it('takes over a lock whose holder crashed and let it expire', async () => {
        await ResourceModel.updateOne(
          { _id: resourceId },
          { $set: { bookingLock: { token: 'crashed', expiresAt: new Date(Date.now() - 1_000) } } },
        );

        const reservation = await reserveAs(TENANT_A, buildRequest(resourceId, START, END));

        expect(reservation.status).toBe('PENDING');
      });

      it('reports the resource as busy while another booking holds a live lock', async () => {
        await ResourceModel.updateOne(
          { _id: resourceId },
          { $set: { bookingLock: { token: 'held', expiresAt: new Date(Date.now() + 60_000) } } },
        );

        await expect(
          reserveAs(TENANT_A, buildRequest(resourceId, START, END)),
        ).rejects.toBeInstanceOf(ReservationBusyError);
        expect(await ReservationModel.countDocuments({ resourceId })).toBe(0);
      });
    });

    describe('input limits', () => {
      it('rejects a reservation longer than 24 hours', async () => {
        await expect(
          reserveAs(
            TENANT_A,
            buildRequest(resourceId, '2026-12-05T10:00:00.000Z', '2026-12-06T10:00:00.001Z'),
          ),
        ).rejects.toThrow('A reservation cannot be longer than 24 hours.');
      });

      it('rejects a reservation more than 365 days ahead', async () => {
        const start = new Date(Date.now() + 366 * 24 * 60 * 60 * 1000);
        const end = new Date(start.getTime() + 60 * 60 * 1000);

        await expect(
          reserveAs(TENANT_A, buildRequest(resourceId, start.toISOString(), end.toISOString())),
        ).rejects.toThrow('Reservations can be made at most 365 days in advance.');
      });

      it('rejects a 12-character string that ObjectId.isValid would accept', async () => {
        await expect(
          reserveAs(TENANT_A, buildRequest('aaaaaaaaaaaa', START, END)),
        ).rejects.toBeInstanceOf(ReservationValidationError);
      });
    });
  });
});
