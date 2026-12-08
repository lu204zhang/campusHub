import { Router, type Router as ExpressRouter } from 'express';

import { login } from '../controllers/auth.controller';
import { createLoginRateLimit, type LoginRateLimitOptions } from '../middleware/loginRateLimit';

// A factory rather than a module singleton, so each app instance gets its own attempt counters.
function createAuthRouter(rateLimitOptions?: LoginRateLimitOptions): ExpressRouter {
  const authRouter: ExpressRouter = Router();
  authRouter.post('/login', createLoginRateLimit(rateLimitOptions), login);
  return authRouter;
}

export { createAuthRouter };
