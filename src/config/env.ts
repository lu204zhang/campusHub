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

function toOrigin(entry: string): string {
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    throw new Error(`CLIENT_ORIGIN entry "${entry}" is not a valid URL.`);
  }
  const isBareOrigin =
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '' &&
    url.username === '' &&
    url.password === '';
  if (!isBareOrigin) {
    throw new Error(
      `CLIENT_ORIGIN entry "${entry}" must be a bare origin such as https://app.example.com.`,
    );
  }
  return url.origin;
}

/** Browser origins allowed to call the API cross-origin, from comma-separated CLIENT_ORIGIN. */
function getAllowedOrigins(): string[] {
  const raw = process.env.CLIENT_ORIGIN ?? '';
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')
    .map(toOrigin);
}

export { getAllowedOrigins, getJwtSecret, getPort, JWT_AUDIENCE, JWT_ISSUER };
