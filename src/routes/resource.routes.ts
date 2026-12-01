import { Router, type Router as ExpressRouter } from 'express';

import { listResources } from '../controllers/resource.controller';
import { authenticate } from '../middleware/auth';

const resourceRouter: ExpressRouter = Router();

resourceRouter.use(authenticate);

resourceRouter.get('/', listResources);

export { resourceRouter };
