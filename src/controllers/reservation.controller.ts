import { asyncHandler } from '../middleware/asyncHandler';
import {
  cancelReservation as cancelReservationForCaller,
  createReservation as createReservationForCaller,
  listReservationsByUser as listReservationsByUserForTenant,
  updateReservationStatus as updateReservationStatusForTenant,
} from '../services/reservation.service';
import type {
  ErrorResponse,
  NewReservation,
  Reservation,
  ReservationStatusUpdateRequest,
  UpdatableReservationStatus,
} from '../types/reservation';
import { isSafeIdentifier } from '../utils/identifiers';

const UPDATABLE_STATUSES: readonly UpdatableReservationStatus[] = ['CONFIRMED', 'CANCELLED'];

function isIsoDateTime(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function isReservationStatusUpdateRequest(value: unknown): value is ReservationStatusUpdateRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.status === 'string' &&
    (UPDATABLE_STATUSES as readonly string[]).includes(candidate.status)
  );
}

// A userId in the body is ignored: the reservation always belongs to the authenticated caller.
function isNewReservation(value: unknown): value is NewReservation {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.resourceId === 'string' &&
    candidate.resourceId.length > 0 &&
    isIsoDateTime(candidate.startTime) &&
    isIsoDateTime(candidate.endTime) &&
    new Date(candidate.startTime).getTime() < new Date(candidate.endTime).getTime()
  );
}

const createReservation = asyncHandler<Record<string, never>, Reservation | ErrorResponse, unknown>(
  async (request, response) => {
    if (!isNewReservation(request.body)) {
      response.status(400).json({
        code: 'INVALID_RESERVATION_REQUEST',
        message:
          'resourceId, startTime, and endTime are required, and startTime must precede endTime.',
      });
      return;
    }

    const { resourceId, startTime, endTime } = request.body;
    const reservation = await createReservationForCaller(request.auth, {
      resourceId,
      startTime,
      endTime,
    });
    response.status(201).json(reservation);
  },
);

const listReservationsByUser = asyncHandler<{ userId: string }, Reservation[] | ErrorResponse>(
  async (request, response) => {
    if (!isSafeIdentifier(request.params.userId)) {
      response.status(400).json({
        code: 'INVALID_USER_ID',
        message: 'userId may only contain letters, digits, "_" and "-" (up to 64 characters).',
      });
      return;
    }

    const reservations = await listReservationsByUserForTenant(
      request.auth.tenantId,
      request.params.userId,
    );
    response.status(200).json(reservations);
  },
);

const updateReservationStatus = asyncHandler<{ id: string }, Reservation | ErrorResponse, unknown>(
  async (request, response) => {
    if (!isReservationStatusUpdateRequest(request.body)) {
      response.status(400).json({
        code: 'INVALID_STATUS_UPDATE_REQUEST',
        message: `status is required and must be one of ${UPDATABLE_STATUSES.join(', ')}.`,
      });
      return;
    }

    const reservation = await updateReservationStatusForTenant(
      request.auth.tenantId,
      request.params.id,
      request.body.status,
    );
    response.status(200).json(reservation);
  },
);

const cancelReservation = asyncHandler<{ id: string }, Reservation | ErrorResponse>(
  async (request, response) => {
    const reservation = await cancelReservationForCaller(request.auth, request.params.id);
    response.status(200).json(reservation);
  },
);

export { cancelReservation, createReservation, listReservationsByUser, updateReservationStatus };
