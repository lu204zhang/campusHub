import type {
  ErrorResponse,
  Reservation,
  ReservationRequest,
  ReservationStatus,
  Resource,
  ResourceType,
} from '@campushub/shared-types';

type CreateReservationDTO = ReservationRequest;
type ApiErrorResponse = ErrorResponse;

/** Who the client is acting as; the API trusts only the signed token issued for it. */
interface Identity {
  tenantId: string;
  userId: string;
}

class CampusHubApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  public constructor(status: number, body: ApiErrorResponse) {
    super(body.message);
    this.name = 'CampusHubApiError';
    this.status = status;
    this.code = body.code;
  }
}

const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
// There is no login yet: in development and E2E runs, tokens come from the E2E server's test-only issuer.
const DEV_AUTH_ENABLED: boolean = import.meta.env.VITE_DEV_AUTH === 'true';

const tokenCache = new Map<string, Promise<string>>();

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === 'string' && typeof candidate.message === 'string';
}

function isTokenResponse(value: unknown): value is { token: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'token' in value &&
    typeof value.token === 'string'
  );
}

function tokenCacheKey(identity: Identity): string {
  return JSON.stringify([identity.tenantId, identity.userId]);
}

async function requestDevToken(identity: Identity): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/__e2e__/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(identity),
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok || !isTokenResponse(body)) {
    throw new CampusHubApiError(
      response.status,
      isApiErrorResponse(body) ? body : { code: 'SIGN_IN_FAILED', message: 'Could not sign in.' },
    );
  }
  return body.token;
}

async function getAccessToken(identity: Identity): Promise<string | undefined> {
  if (!DEV_AUTH_ENABLED) {
    return undefined;
  }
  const key = tokenCacheKey(identity);
  let token = tokenCache.get(key);
  if (token === undefined) {
    token = requestDevToken(identity);
    tokenCache.set(key, token);
    void token.catch(() => tokenCache.delete(key));
  }
  return token;
}

async function request<TResponse>(
  identity: Identity,
  path: string,
  init?: RequestInit,
  isRetry = false,
): Promise<TResponse> {
  const token = await getAccessToken(identity);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(token !== undefined ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  // An expired cached token: drop it and retry once with a fresh one.
  if (response.status === 401 && token !== undefined && !isRetry) {
    tokenCache.delete(tokenCacheKey(identity));
    return request<TResponse>(identity, path, init, true);
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => undefined);
    const errorBody: ApiErrorResponse = isApiErrorResponse(body)
      ? body
      : { code: 'UNKNOWN_ERROR', message: `Request failed with status ${response.status}.` };
    throw new CampusHubApiError(response.status, errorBody);
  }

  return (await response.json()) as TResponse;
}

async function fetchResources(
  identity: Identity,
  type?: ResourceType,
  isAvailable?: boolean,
): Promise<Resource[]> {
  const params = new URLSearchParams();
  if (type !== undefined) {
    params.set('type', type);
  }
  if (isAvailable !== undefined) {
    params.set('isAvailable', String(isAvailable));
  }

  const query = params.size > 0 ? `?${params.toString()}` : '';
  return request<Resource[]>(identity, `/resources${query}`);
}

async function createReservation(
  identity: Identity,
  payload: CreateReservationDTO,
): Promise<Reservation> {
  return request<Reservation>(identity, '/reservations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function fetchUserReservations(identity: Identity): Promise<Reservation[]> {
  return request<Reservation[]>(
    identity,
    `/reservations/user/${encodeURIComponent(identity.userId)}`,
  );
}

async function cancelReservation(identity: Identity, reservationId: string): Promise<Reservation> {
  return request<Reservation>(
    identity,
    `/reservations/${encodeURIComponent(reservationId)}/cancel`,
    { method: 'PATCH' },
  );
}

function resolveApiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof CampusHubApiError ? error.message : fallback;
}

export {
  CampusHubApiError,
  cancelReservation,
  createReservation,
  fetchResources,
  fetchUserReservations,
  resolveApiErrorMessage,
  type CreateReservationDTO,
  type Identity,
  type Reservation,
  type ReservationStatus,
  type Resource,
  type ResourceType,
};
