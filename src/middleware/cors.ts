import type { NextFunction, Request, Response } from 'express';

import type { ErrorResponse } from '../types/reservation';

const ALLOWED_METHODS = 'GET, POST, PATCH, OPTIONS';
const ALLOWED_HEADERS = 'Authorization, Content-Type';
const PREFLIGHT_MAX_AGE_SECONDS = '600';

type CorsMiddleware = (
  request: Request,
  response: Response<ErrorResponse>,
  next: NextFunction,
) => void;

// Exact-match allowlist, no wildcard and no credentials: the API authenticates with bearer tokens,
// not cookies. Must run before authenticate so browser preflights are not rejected with 401.
function createCors(allowedOrigins: readonly string[]): CorsMiddleware {
  const allowed: ReadonlySet<string> = new Set(allowedOrigins);

  return (request, response, next): void => {
    response.vary('Origin');
    const { origin } = request.headers;
    const isAllowedOrigin = origin !== undefined && allowed.has(origin);
    if (isAllowedOrigin) {
      response.set('Access-Control-Allow-Origin', origin);
    }

    const isPreflight =
      request.method === 'OPTIONS' &&
      request.headers['access-control-request-method'] !== undefined;
    if (!isPreflight) {
      next();
      return;
    }

    if (!isAllowedOrigin) {
      response.status(403).json({
        code: 'CORS_ORIGIN_NOT_ALLOWED',
        message: 'This origin is not allowed to call the API.',
      });
      return;
    }
    response
      .set({
        'Access-Control-Allow-Methods': ALLOWED_METHODS,
        'Access-Control-Allow-Headers': ALLOWED_HEADERS,
        'Access-Control-Max-Age': PREFLIGHT_MAX_AGE_SECONDS,
      })
      .status(204)
      .end();
  };
}

export { createCors };
