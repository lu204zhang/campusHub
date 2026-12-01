const MIN_JWT_SECRET_LENGTH = 32;
const JWT_ISSUER = 'campushub';
const JWT_AUDIENCE = 'campushub-api';

function getPort(): number {
  return Number(process.env.PORT ?? 3000);
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (secret === undefined || secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET environment variable must be set to at least ${MIN_JWT_SECRET_LENGTH} characters.`,
    );
  }
  return new TextEncoder().encode(secret);
}

export { getJwtSecret, getPort, JWT_AUDIENCE, JWT_ISSUER };
