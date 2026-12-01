import { SignJWT } from 'jose';

import { getJwtSecret, JWT_AUDIENCE, JWT_ISSUER } from '../config/env';
import type { Role } from '../types/auth';

interface TokenIdentity {
  tenantId: string;
  userId: string;
  role?: Role;
}

interface TokenOptions {
  /** A duration such as '15m', or an absolute expiry in epoch seconds. */
  expiresAt?: string | number;
  issuer?: string;
  audience?: string;
  secret?: Uint8Array;
}

// Test-only token issuer for Jest and the E2E server; production tokens come from a real identity provider.
async function signAccessToken(
  identity: TokenIdentity,
  options: TokenOptions = {},
): Promise<string> {
  return new SignJWT({ tenantId: identity.tenantId, role: identity.role ?? 'student' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(identity.userId)
    .setIssuer(options.issuer ?? JWT_ISSUER)
    .setAudience(options.audience ?? JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(options.expiresAt ?? '15m')
    .sign(options.secret ?? getJwtSecret());
}

async function bearer(identity: TokenIdentity, options: TokenOptions = {}): Promise<string> {
  return `Bearer ${await signAccessToken(identity, options)}`;
}

export { bearer, signAccessToken, type TokenIdentity, type TokenOptions };
