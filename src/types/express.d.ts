import 'express';

import type { AuthContext } from './auth';

declare global {
  namespace Express {
    interface Request {
      /** Set by authenticate from the verified JWT before any handler that depends on it runs. */
      auth: AuthContext;
    }
  }
}

export {};
