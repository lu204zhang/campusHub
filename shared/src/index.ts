type ResourceType = 'ROOM' | 'EQUIPMENT' | 'LAB';

interface Resource {
  id: string;
  tenantId: string;
  name: string;
  type: ResourceType;
  location: string;
  isAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED';

interface Reservation {
  id: string;
  tenantId: string;
  resourceId: string;
  userId: string;
  startTime: string;
  endTime: string;
  status: ReservationStatus;
  createdAt: string;
  updatedAt: string;
}

interface ReservationRequest {
  resourceId: string;
  userId: string;
  startTime: string;
  endTime: string;
}

interface ErrorResponse {
  code: string;
  message: string;
}

type UserRole = 'student' | 'staff';

interface LoginRequest {
  tenantId: string;
  username: string;
  password: string;
}

interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  role: UserRole;
}

interface LoginResponse {
  /** Bearer token for the Authorization header. */
  token: string;
  /** ISO 8601 time after which the token is rejected. */
  expiresAt: string;
  user: AuthenticatedUser;
}

export {
  type AuthenticatedUser,
  type ErrorResponse,
  type LoginRequest,
  type LoginResponse,
  type Reservation,
  type ReservationRequest,
  type ReservationStatus,
  type Resource,
  type ResourceType,
  type UserRole,
};
