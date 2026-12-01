import type {
  ErrorResponse,
  Reservation,
  ReservationRequest,
  ReservationStatus,
} from '@campushub/shared-types';

/** Statuses a reservation can be moved to; PENDING is only ever set on creation. */
type UpdatableReservationStatus = Exclude<ReservationStatus, 'PENDING'>;

/** What the server reads from a booking request; the owner always comes from the caller's token. */
type NewReservation = Pick<ReservationRequest, 'resourceId' | 'startTime' | 'endTime'>;

interface ReservationStatusUpdateRequest {
  status: UpdatableReservationStatus;
}

export {
  type ErrorResponse,
  type NewReservation,
  type Reservation,
  type ReservationRequest,
  type ReservationStatus,
  type ReservationStatusUpdateRequest,
  type UpdatableReservationStatus,
};
