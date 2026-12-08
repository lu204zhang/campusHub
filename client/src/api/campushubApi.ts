import type {
  ErrorResponse,
  LoginRequest,
  LoginResponse,
  Reservation,
  ReservationRequest,
  ReservationStatus,
  Resource,
  ResourceType,
  UserRole,
} from '@campushub/shared-types';

type CreateReservationDTO = ReservationRequest;
type ApiErrorResponse = ErrorResponse;

/** The signed-in user. Requests send only the access token; the API trusts nothing else. */
interface Identity {
  tenantId: string;
  userId: string;
  role: UserRole;
  accessToken: string;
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

const SESSION_EXPIRED: ApiErrorResponse = {
  code: 'SESSION_EXPIRED',
  message: 'Your session has expired. Sign out and sign in again.',
};

function isApiErrorResponse(value: unknown): value is ApiErrorResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return typeof candidate.code === 'string' && typeof candidate.message === 'string';
}

async function toApiError(response: Response): Promise<CampusHubApiError> {
  const body: unknown = await response.json().catch(() => undefined);
  const errorBody: ApiErrorResponse = isApiErrorResponse(body)
    ? body
    : { code: 'UNKNOWN_ERROR', message: `Request failed with status ${response.status}.` };
  return new CampusHubApiError(response.status, errorBody);
}

async function login(credentials: LoginRequest): Promise<Identity> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  if (!response.ok) {
    throw await toApiError(response);
  }
  const session = (await response.json()) as LoginResponse;
  return { ...session.user, accessToken: session.token };
}

async function request<TResponse>(
  identity: Identity,
  path: string,
  init?: RequestInit,
): Promise<TResponse> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${identity.accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (response.status === 401) {
    throw new CampusHubApiError(401, SESSION_EXPIRED);
  }
  if (!response.ok) {
    throw await toApiError(response);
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
  login,
  resolveApiErrorMessage,
  type CreateReservationDTO,
  type Identity,
  type Reservation,
  type ReservationStatus,
  type Resource,
  type ResourceType,
};
