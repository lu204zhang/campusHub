import { asyncHandler } from '../middleware/asyncHandler';
import { login as loginWithPassword } from '../services/auth.service';
import type { LoginRequest, LoginResponse } from '../types/auth';
import type { ErrorResponse } from '../types/reservation';
import { isSafeIdentifier } from '../utils/identifiers';

const MAX_PASSWORD_LENGTH = 256;

function isLoginRequest(value: unknown): value is LoginRequest {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    isSafeIdentifier(candidate.tenantId) &&
    isSafeIdentifier(candidate.username) &&
    typeof candidate.password === 'string' &&
    candidate.password.length > 0 &&
    candidate.password.length <= MAX_PASSWORD_LENGTH
  );
}

const login = asyncHandler<Record<string, never>, LoginResponse | ErrorResponse, unknown>(
  async (request, response) => {
    if (!isLoginRequest(request.body)) {
      response.status(400).json({
        code: 'INVALID_LOGIN_REQUEST',
        message: 'tenantId, username and password are required.',
      });
      return;
    }

    const { tenantId, username, password } = request.body;
    const session = await loginWithPassword({ tenantId, username, password });
    response.status(200).json(session);
  },
);

export { login };
