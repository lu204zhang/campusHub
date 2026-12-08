import { SignJWT } from 'jose';

import { getJwtSecret, JWT_AUDIENCE, JWT_ISSUER } from '../config/env';
import { UserModel } from '../models/User.model';
import type { AuthContext, LoginRequest, LoginResponse } from '../types/auth';
import { hashPassword, verifyPassword } from '../utils/password';

const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;

class InvalidCredentialsError extends Error {
  public constructor() {
    super('Invalid tenant, username or password.');
    this.name = 'InvalidCredentialsError';
  }
}

let timingEqualizerHash: Promise<string> | undefined;

// Hashing against a dummy value when the user doesn't exist makes "unknown user" take as long as
// "wrong password", so response times don't reveal which usernames exist.
function getTimingEqualizerHash(): Promise<string> {
  timingEqualizerHash ??= hashPassword('campushub-timing-equalizer');
  return timingEqualizerHash;
}

async function issueAccessToken(user: AuthContext): Promise<LoginResponse> {
  const expiresAtSeconds = Math.floor(Date.now() / 1000) + ACCESS_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ tenantId: user.tenantId, role: user.role })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.userId)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresAtSeconds)
    .sign(getJwtSecret());
  return { token, expiresAt: new Date(expiresAtSeconds * 1000).toISOString(), user };
}

async function login(request: LoginRequest): Promise<LoginResponse> {
  const user = await UserModel.findOne({
    tenantId: request.tenantId,
    username: request.username,
  });

  if (user === null) {
    await verifyPassword(request.password, await getTimingEqualizerHash());
    throw new InvalidCredentialsError();
  }
  if (!(await verifyPassword(request.password, user.passwordHash))) {
    throw new InvalidCredentialsError();
  }

  return issueAccessToken({ userId: user.username, tenantId: user.tenantId, role: user.role });
}

export { InvalidCredentialsError, login };
