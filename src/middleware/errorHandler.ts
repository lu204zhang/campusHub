import type { ErrorRequestHandler } from 'express';

import { InvalidCredentialsError } from '../services/auth.service';
import {
  ReservationBusyError,
  ReservationConflictError,
  ReservationNotFoundError,
  ReservationTransitionError,
  ReservationValidationError,
} from '../services/reservation.service';
import type { ErrorResponse } from '../types/reservation';

// Errors raised by Express itself (e.g. body-parser) carry a 4xx status; keep it instead of reporting 500.
function clientErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return undefined;
  }
  const { status } = error;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next): void => {
  if (error instanceof InvalidCredentialsError) {
    // One message for unknown users and wrong passwords, so accounts can't be enumerated.
    const body: ErrorResponse = { code: 'INVALID_CREDENTIALS', message: error.message };
    response.status(401).json(body);
    return;
  }

  if (error instanceof ReservationConflictError) {
    const body: ErrorResponse = { code: 'RESERVATION_CONFLICT', message: error.message };
    response.status(409).json(body);
    return;
  }

  if (error instanceof ReservationTransitionError) {
    const body: ErrorResponse = { code: 'INVALID_STATUS_TRANSITION', message: error.message };
    response.status(409).json(body);
    return;
  }

  if (error instanceof ReservationNotFoundError) {
    const body: ErrorResponse = { code: 'RESERVATION_NOT_FOUND', message: error.message };
    response.status(404).json(body);
    return;
  }

  if (error instanceof ReservationValidationError) {
    const body: ErrorResponse = { code: 'VALIDATION_ERROR', message: error.message };
    response.status(400).json(body);
    return;
  }

  if (error instanceof ReservationBusyError) {
    const body: ErrorResponse = { code: 'RESOURCE_BUSY', message: error.message };
    response.status(503).set('Retry-After', '1').json(body);
    return;
  }

  const clientStatus = clientErrorStatus(error);
  if (clientStatus !== undefined) {
    const body: ErrorResponse =
      clientStatus === 413
        ? { code: 'PAYLOAD_TOO_LARGE', message: 'The request body is too large.' }
        : { code: 'BAD_REQUEST', message: 'The request could not be processed.' };
    response.status(clientStatus).json(body);
    return;
  }

  console.error('Unhandled error:', error);
  const body: ErrorResponse = { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' };
  response.status(500).json(body);
};

export { errorHandler };
