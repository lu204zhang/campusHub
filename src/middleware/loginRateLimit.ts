import type { NextFunction, Request, Response } from 'express';

import type { ErrorResponse } from '../types/reservation';
import { isSafeIdentifier } from '../utils/identifiers';

interface LoginRateLimitOptions {
  maxAttempts: number;
  windowMs: number;
  now?: () => number;
}

interface AttemptWindow {
  count: number;
  resetAt: number;
}

type LoginRateLimit = (
  request: Request,
  response: Response<ErrorResponse>,
  next: NextFunction,
) => void;

const DEFAULT_OPTIONS: LoginRateLimitOptions = { maxAttempts: 10, windowMs: 15 * 60 * 1000 };
const PRUNE_THRESHOLD = 10_000;

function accountKey(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }
  const { tenantId, username } = body as Record<string, unknown>;
  return isSafeIdentifier(tenantId) && isSafeIdentifier(username)
    ? `${tenantId}/${username}`
    : undefined;
}

// Per-account fixed window, kept in memory: enough for a single instance. Malformed requests are
// not counted; the controller rejects them with 400 before any password hashing happens.
function createLoginRateLimit(options: LoginRateLimitOptions = DEFAULT_OPTIONS): LoginRateLimit {
  const attempts = new Map<string, AttemptWindow>();
  const now = options.now ?? Date.now;

  return (request, response, next): void => {
    const key = accountKey(request.body);
    if (key === undefined) {
      next();
      return;
    }

    const currentTime = now();
    if (attempts.size > PRUNE_THRESHOLD) {
      for (const [trackedKey, window] of attempts) {
        if (window.resetAt <= currentTime) {
          attempts.delete(trackedKey);
        }
      }
    }

    let window = attempts.get(key);
    if (window === undefined || window.resetAt <= currentTime) {
      window = { count: 0, resetAt: currentTime + options.windowMs };
      attempts.set(key, window);
    }
    window.count += 1;

    if (window.count > options.maxAttempts) {
      response
        .status(429)
        .set('Retry-After', String(Math.ceil((window.resetAt - currentTime) / 1000)))
        .json({
          code: 'TOO_MANY_LOGIN_ATTEMPTS',
          message: 'Too many sign-in attempts for this account. Try again later.',
        });
      return;
    }
    next();
  };
}

export { createLoginRateLimit, type LoginRateLimitOptions };
