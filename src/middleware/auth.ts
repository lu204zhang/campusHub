import type { NextFunction, Request, Response } from 'express';
import { errors, jwtVerify, type JWTPayload } from 'jose';

import { getJwtSecret, JWT_AUDIENCE, JWT_ISSUER } from '../config/env';
import type { AuthContext, Role } from '../types/auth';
import type { ErrorResponse } from '../types/reservation';
import { isSafeIdentifier } from '../utils/identifiers';

const BEARER_PREFIX = 'Bearer ';
const ROLES: readonly Role[] = ['student', 'staff'];

function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

function toAuthContext(payload: JWTPayload): AuthContext | undefined {
  const { sub, tenantId, role } = payload;
  if (!isSafeIdentifier(sub) || !isSafeIdentifier(tenantId) || !isRole(role)) {
    return undefined;
  }
  return { userId: sub, tenantId, role };
}

function sendUnauthenticated(response: Response<ErrorResponse>): void {
  response
    .status(401)
    .set('WWW-Authenticate', 'Bearer')
    .json({ code: 'UNAUTHENTICATED', message: 'A valid bearer token is required.' });
}

function sendForbidden(response: Response<ErrorResponse>, message: string): void {
  response.status(403).json({ code: 'FORBIDDEN', message });
}

// Tenant, user and role come only from a verified token, never from headers or the request body.
function authenticate(
  request: Request,
  response: Response<ErrorResponse>,
  next: NextFunction,
): void {
  const header = request.headers.authorization;
  if (header === undefined || !header.startsWith(BEARER_PREFIX)) {
    sendUnauthenticated(response);
    return;
  }

  jwtVerify(header.slice(BEARER_PREFIX.length).trim(), getJwtSecret(), {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    requiredClaims: ['sub', 'exp'],
  })
    .then(({ payload }): void => {
      const caller = toAuthContext(payload);
      if (caller === undefined) {
        sendUnauthenticated(response);
        return;
      }
      request.auth = caller;
      next();
    })
    .catch((error: unknown): void => {
      if (error instanceof errors.JOSEError) {
        sendUnauthenticated(response);
        return;
      }
      next(error);
    });
}

function requireRole(
  role: Role,
): (request: Request, response: Response<ErrorResponse>, next: NextFunction) => void {
  return (request, response, next): void => {
    if (request.auth.role !== role) {
      sendForbidden(response, `This action requires the ${role} role.`);
      return;
    }
    next();
  };
}

// For routes with a :userId param: students may only act on their own user ID; staff may act on any.
function requireSelfOrStaff(
  request: Request,
  response: Response<ErrorResponse>,
  next: NextFunction,
): void {
  if (request.auth.role !== 'staff' && request.params.userId !== request.auth.userId) {
    sendForbidden(response, 'You can only access your own reservations.');
    return;
  }
  next();
}

export { authenticate, requireRole, requireSelfOrStaff };
