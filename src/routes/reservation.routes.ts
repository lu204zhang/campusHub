import { Router, type Router as ExpressRouter } from 'express';

import {
  cancelReservation,
  createReservation,
  listReservationsByUser,
  updateReservationStatus,
} from '../controllers/reservation.controller';
import { authenticate, requireRole, requireSelfOrStaff } from '../middleware/auth';

const reservationRouter: ExpressRouter = Router();

reservationRouter.use(authenticate);

reservationRouter.post('/', createReservation);
reservationRouter.get('/user/:userId', requireSelfOrStaff, listReservationsByUser);
// Ownership is enforced in the cancellation query itself (see cancelReservation in the service).
reservationRouter.patch('/:id/cancel', cancelReservation);
reservationRouter.patch('/:id/status', requireRole('staff'), updateReservationStatus);

export { reservationRouter };
