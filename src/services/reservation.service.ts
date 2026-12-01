import { setTimeout as delay } from 'node:timers/promises';

import { Types } from 'mongoose';

import { ReservationModel, type ReservationDocument } from '../models/Reservation.model';
import { ResourceModel } from '../models/Resource.model';
import type { AuthContext } from '../types/auth';
import type {
  NewReservation,
  Reservation,
  ReservationStatus,
  UpdatableReservationStatus,
} from '../types/reservation';
import { isObjectIdString } from '../utils/identifiers';

const MAX_RESERVATION_DURATION_MS = 24 * 60 * 60 * 1000;
const MAX_ADVANCE_BOOKING_MS = 365 * 24 * 60 * 60 * 1000;

const LOCK_TTL_MS = 5_000;
const LOCK_RETRY_DELAY_MS = 20;
const LOCK_MAX_WAIT_MS = 2_000;

class ReservationValidationError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ReservationValidationError';
  }
}

class ReservationConflictError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ReservationConflictError';
  }
}

class ReservationNotFoundError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ReservationNotFoundError';
  }
}

class ReservationTransitionError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ReservationTransitionError';
  }
}

class ReservationBusyError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ReservationBusyError';
  }
}

interface ReservationFilter {
  _id: string;
  tenantId: string;
  userId?: string;
}

function toReservation(document: ReservationDocument): Reservation {
  return {
    id: document._id.toString(),
    tenantId: document.tenantId,
    resourceId: document.resourceId.toString(),
    userId: document.userId,
    startTime: document.startTime.toISOString(),
    endTime: document.endTime.toISOString(),
    status: document.status,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

// CANCELLED is terminal, so a cancelled booking can never be revived into a slot someone else holds.
function allowedPreviousStatuses(status: UpdatableReservationStatus): ReservationStatus[] {
  switch (status) {
    case 'CONFIRMED':
      return ['PENDING'];
    case 'CANCELLED':
      return ['PENDING', 'CONFIRMED'];
  }
}

async function tryAcquireBookingLock(
  tenantId: string,
  resourceId: Types.ObjectId,
  token: string,
): Promise<boolean> {
  const now = new Date();
  const result = await ResourceModel.updateOne(
    {
      _id: resourceId,
      tenantId,
      $or: [{ bookingLock: { $exists: false } }, { 'bookingLock.expiresAt': { $lte: now } }],
    },
    { $set: { bookingLock: { token, expiresAt: new Date(now.getTime() + LOCK_TTL_MS) } } },
  );
  return result.modifiedCount === 1;
}

// Serializes bookings per resource so the overlap check and the insert cannot interleave.
// A single-document update is atomic on a standalone MongoDB; the TTL frees locks left by a crash.
async function withBookingLock<T>(
  tenantId: string,
  resourceId: Types.ObjectId,
  work: () => Promise<T>,
): Promise<T> {
  const token = new Types.ObjectId().toHexString();
  const deadline = Date.now() + LOCK_MAX_WAIT_MS;
  while (!(await tryAcquireBookingLock(tenantId, resourceId, token))) {
    if (Date.now() >= deadline) {
      throw new ReservationBusyError(
        'The resource is busy with another booking. Try again shortly.',
      );
    }
    await delay(LOCK_RETRY_DELAY_MS);
  }

  try {
    return await work();
  } finally {
    await ResourceModel.updateOne(
      { _id: resourceId, tenantId, 'bookingLock.token': token },
      { $unset: { bookingLock: 1 } },
    );
  }
}

async function createReservation(
  actor: AuthContext,
  request: NewReservation,
): Promise<Reservation> {
  if (!isObjectIdString(request.resourceId)) {
    throw new ReservationValidationError('resourceId is not a valid identifier.');
  }

  const resourceId = new Types.ObjectId(request.resourceId);
  const startTime = new Date(request.startTime);
  const endTime = new Date(request.endTime);

  // Negated comparison so NaN (unparseable) dates are rejected too.
  if (!(startTime.getTime() < endTime.getTime())) {
    throw new ReservationValidationError(
      'startTime and endTime must be valid dates, and startTime must precede endTime.',
    );
  }
  if (endTime.getTime() - startTime.getTime() > MAX_RESERVATION_DURATION_MS) {
    throw new ReservationValidationError('A reservation cannot be longer than 24 hours.');
  }
  if (startTime.getTime() - Date.now() > MAX_ADVANCE_BOOKING_MS) {
    throw new ReservationValidationError('Reservations can be made at most 365 days in advance.');
  }

  const { tenantId } = actor;
  const resourceExists = await ResourceModel.exists({ _id: resourceId, tenantId });
  if (!resourceExists) {
    throw new ReservationValidationError(
      `Resource ${request.resourceId} was not found for this tenant.`,
    );
  }

  return withBookingLock(tenantId, resourceId, async (): Promise<Reservation> => {
    const hasConflict = await ReservationModel.exists({
      tenantId,
      resourceId,
      status: { $ne: 'CANCELLED' },
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    });
    if (hasConflict) {
      throw new ReservationConflictError(
        `Resource ${request.resourceId} is already reserved for the requested time window.`,
      );
    }

    const created = await ReservationModel.create({
      tenantId,
      resourceId,
      userId: actor.userId,
      startTime,
      endTime,
      status: 'PENDING',
    });
    return toReservation(created);
  });
}

async function listReservationsByUser(tenantId: string, userId: string): Promise<Reservation[]> {
  const documents = await ReservationModel.find({ tenantId, userId }).sort({ startTime: 1 });
  return documents.map(toReservation);
}

async function transitionReservation(
  filter: ReservationFilter,
  status: UpdatableReservationStatus,
): Promise<Reservation> {
  if (!isObjectIdString(filter._id)) {
    throw new ReservationValidationError('Reservation id is not a valid identifier.');
  }

  const updated = await ReservationModel.findOneAndUpdate(
    { ...filter, status: { $in: allowedPreviousStatuses(status) } },
    { status },
    { returnDocument: 'after' },
  );
  if (updated) {
    return toReservation(updated);
  }

  // Not owned by the caller looks the same as not existing, so IDs of others' bookings are not confirmed.
  if (!(await ReservationModel.exists(filter))) {
    throw new ReservationNotFoundError(`Reservation ${filter._id} was not found for this tenant.`);
  }
  throw new ReservationTransitionError(
    `Reservation ${filter._id} cannot be changed to ${status} from its current status.`,
  );
}

async function updateReservationStatus(
  tenantId: string,
  id: string,
  status: UpdatableReservationStatus,
): Promise<Reservation> {
  return transitionReservation({ _id: id, tenantId }, status);
}

async function cancelReservation(actor: AuthContext, id: string): Promise<Reservation> {
  const filter: ReservationFilter =
    actor.role === 'staff'
      ? { _id: id, tenantId: actor.tenantId }
      : { _id: id, tenantId: actor.tenantId, userId: actor.userId };
  return transitionReservation(filter, 'CANCELLED');
}

export {
  cancelReservation,
  createReservation,
  listReservationsByUser,
  ReservationBusyError,
  ReservationConflictError,
  ReservationNotFoundError,
  ReservationTransitionError,
  ReservationValidationError,
  updateReservationStatus,
};
