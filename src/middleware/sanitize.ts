import type { NextFunction, Request, Response } from 'express';

import type { ErrorResponse } from '../types/reservation';

const MAX_DEPTH = 10;
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

function isDisallowedKey(key: string): boolean {
  return key.startsWith('$') || key.includes('.') || PROTOTYPE_KEYS.has(key);
}

function containsDisallowedKey(value: unknown, depth: number): boolean {
  if (depth > MAX_DEPTH) {
    return true;
  }
  if (Array.isArray(value)) {
    const items: unknown[] = value;
    return items.some((item) => containsDisallowedKey(item, depth + 1));
  }
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return Object.entries(value).some(
    ([key, nested]) => isDisallowedKey(key) || containsDisallowedKey(nested, depth + 1),
  );
}

// Rejects rather than strips: Express 5 makes req.query read-only, and silently dropping keys hides attacks.
function sanitizeInput(
  request: Request,
  response: Response<ErrorResponse>,
  next: NextFunction,
): void {
  const body: unknown = request.body;
  const query: unknown = request.query;
  if (containsDisallowedKey(body, 0) || containsDisallowedKey(query, 0)) {
    response.status(400).json({
      code: 'DISALLOWED_INPUT',
      message:
        'Request contains a disallowed key (MongoDB operators, dotted paths, or prototype keys).',
    });
    return;
  }
  next();
}

export { sanitizeInput };
