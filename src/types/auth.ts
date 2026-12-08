import type {
  AuthenticatedUser,
  LoginRequest,
  LoginResponse,
  UserRole,
} from '@campushub/shared-types';

type Role = UserRole;

/** The verified caller, as carried in the access token. */
type AuthContext = AuthenticatedUser;

export { type AuthContext, type LoginRequest, type LoginResponse, type Role };
