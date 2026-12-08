import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { apiAuthHeaders, e2eAccount, signIn } from './support/session.ts';

// Acceptance tests for e2e/scenarios/reservation.feature. "Given" steps that set up data go
// straight to the API; the steps a student performs go through the UI.

const API_URL = 'http://localhost:3000';
const API_BASE_URL = `${API_URL}/api/v1`;
const TENANT_A = 'tenant-a';
const TENANT_B = 'tenant-b';
const STUDENT = 'student-1';
const OTHER_STUDENT = 'student-2';
const CONFLICT_MESSAGE = 'This resource is already reserved for the selected time window.';

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${API_URL}/__e2e__/reset`);
  expect(response.status()).toBe(204);
});

// --- Time helpers: scenarios say "tomorrow 10:00"; inputs and the API need concrete values ---

function toLocalInputValue(when: string): string {
  const match = /^(yesterday|tomorrow) (\d{2}):(\d{2})$/.exec(when);
  if (match === null) {
    throw new Error(`Unsupported scenario time "${when}".`);
  }
  const [, day, hours, minutes] = match;
  const date = new Date();
  date.setDate(date.getDate() + (day === 'tomorrow' ? 1 : -1));
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${hours}:${minutes}`;
}

function toIsoString(when: string): string {
  // A date-time string without an offset is parsed as local time, matching the browser.
  return new Date(toLocalInputValue(when)).toISOString();
}

// --- API helpers for Given steps ---

interface IdentifiedRecord {
  id: string;
  name?: unknown;
}

function isIdentifiedRecord(value: unknown): value is IdentifiedRecord {
  return (
    typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
  );
}

// Signs in through the real login endpoint as one of the E2E server's seeded accounts.
async function authHeaders(
  request: APIRequestContext,
  tenantId: string,
  userId: string,
): Promise<Record<string, string>> {
  return apiAuthHeaders(request, API_BASE_URL, e2eAccount(tenantId, userId));
}

async function findResourceId(
  request: APIRequestContext,
  tenantId: string,
  name: string,
): Promise<string> {
  const response = await request.get(`${API_URL}/api/v1/resources`, {
    headers: await authHeaders(request, tenantId, STUDENT),
  });
  expect(response.ok()).toBe(true);
  const body: unknown = await response.json();
  const resource = (Array.isArray(body) ? body : [])
    .filter(isIdentifiedRecord)
    .find((candidate) => candidate.name === name);
  if (resource === undefined) {
    throw new Error(`Resource "${name}" is not seeded for ${tenantId}.`);
  }
  return resource.id;
}

interface ReservationSetup {
  tenantId: string;
  userId: string;
  resourceName: string;
  from: string;
  to: string;
}

async function reserveViaApi(request: APIRequestContext, setup: ReservationSetup): Promise<string> {
  const resourceId = await findResourceId(request, setup.tenantId, setup.resourceName);
  const response = await request.post(`${API_URL}/api/v1/reservations`, {
    headers: await authHeaders(request, setup.tenantId, setup.userId),
    data: {
      resourceId,
      startTime: toIsoString(setup.from),
      endTime: toIsoString(setup.to),
    },
  });
  expect(response.status()).toBe(201);
  const body: unknown = await response.json();
  if (!isIdentifiedRecord(body)) {
    throw new Error('The API did not return the created reservation.');
  }
  return body.id;
}

async function cancelViaApi(
  request: APIRequestContext,
  tenantId: string,
  ownerId: string,
  reservationId: string,
): Promise<void> {
  const response = await request.patch(`${API_URL}/api/v1/reservations/${reservationId}/cancel`, {
    headers: await authHeaders(request, tenantId, ownerId),
  });
  expect(response.status()).toBe(200);
}

async function countReservations(
  request: APIRequestContext,
  tenantId: string,
  userId: string,
): Promise<number> {
  const response = await request.get(`${API_URL}/api/v1/reservations/user/${userId}`, {
    headers: await authHeaders(request, tenantId, userId),
  });
  expect(response.ok()).toBe(true);
  const body: unknown = await response.json();
  return Array.isArray(body) ? body.length : 0;
}

// --- UI helpers ---

// The Background: a student is signed in to CampusHub as student-1 of tenant-a.
async function openHomePage(page: Page, tenantId = TENANT_A, userId = STUDENT): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'CampusHub' })).toBeVisible();
  await signIn(page, e2eAccount(tenantId, userId));
}

function resourceCard(page: Page, name: string): Locator {
  return page.getByRole('article', { name });
}

function resourceNames(page: Page): Locator {
  return page.getByRole('article').getByRole('heading', { level: 3 });
}

function bookingForm(page: Page, resourceName: string): Locator {
  return page.getByRole('form', { name: `Book ${resourceName}` });
}

function bookingsList(page: Page): Locator {
  return page.getByRole('list', { name: 'My bookings' });
}

async function filterByType(page: Page, type: string): Promise<void> {
  await page.getByRole('button', { name: type, exact: true }).click();
}

async function openBookingForm(page: Page, resourceName: string): Promise<Locator> {
  await resourceCard(page, resourceName).getByRole('button', { name: 'Book' }).click();
  const form = bookingForm(page, resourceName);
  await expect(form).toBeVisible();
  return form;
}

async function submitBooking(form: Locator, from: string, to: string): Promise<void> {
  if (from !== '') {
    await form.getByLabel('Start time').fill(toLocalInputValue(from));
  }
  if (to !== '') {
    await form.getByLabel('End time').fill(toLocalInputValue(to));
  }
  await form.getByRole('button', { name: 'Confirm booking' }).click();
}

async function reserveThroughUi(
  page: Page,
  resourceName: string,
  from: string,
  to: string,
): Promise<Locator> {
  const form = await openBookingForm(page, resourceName);
  await submitBooking(form, from, to);
  return form;
}

async function bookingRow(page: Page, from: string, to: string): Promise<Locator> {
  // Format the range inside the browser so the locale matches the app's Intl formatting.
  const rangeText = await page.evaluate(
    ([start, end]) => {
      const formatter = new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      return `${formatter.format(new Date(start))} → ${formatter.format(new Date(end))}`;
    },
    [toIsoString(from), toIsoString(to)] as const,
  );
  return bookingsList(page).getByRole('listitem').filter({ hasText: rangeText });
}

async function expectBookingWithStatus(
  page: Page,
  from: string,
  to: string,
  status: string,
): Promise<Locator> {
  const row = await bookingRow(page, from, to);
  await expect(row).toBeVisible();
  await expect(row.getByText(status, { exact: true })).toBeVisible();
  return row;
}

// --- Scenarios ---

test.describe('Rule: Students can browse and filter their campus resources', () => {
  test('Student sees every resource on their campus @smoke', async ({ page }) => {
    await openHomePage(page);

    await expect(resourceNames(page)).toHaveText(['3D Printer', 'Chemistry Lab', 'Study Room 101']);
    await expect(
      resourceCard(page, 'Chemistry Lab').getByText('Unavailable', { exact: true }),
    ).toBeVisible();
  });

  const filterExamples = [
    { type: 'ROOM', resource: 'Study Room 101' },
    { type: 'EQUIPMENT', resource: '3D Printer' },
    { type: 'LAB', resource: 'Chemistry Lab' },
  ];
  for (const { type, resource } of filterExamples) {
    test(`Student filters resources by type ${type}`, async ({ page }) => {
      await openHomePage(page);

      await filterByType(page, type);

      await expect(resourceNames(page)).toHaveText([resource]);
    });
  }

  test('Student cannot book an unavailable resource', async ({ page }) => {
    await openHomePage(page);

    await expect(
      resourceCard(page, 'Chemistry Lab').getByRole('button', { name: 'Book' }),
    ).toBeDisabled();
  });
});

test.describe('Rule: Students can reserve an available resource for a future time window', () => {
  test('Student successfully reserves an available study room @smoke @booking', async ({
    page,
  }) => {
    await openHomePage(page);

    await filterByType(page, 'ROOM');
    const form = await reserveThroughUi(page, 'Study Room 101', 'tomorrow 10:00', 'tomorrow 11:00');

    await expect(form).toBeHidden();
    await expectBookingWithStatus(page, 'tomorrow 10:00', 'tomorrow 11:00', 'PENDING');
  });

  test('Student books back-to-back with an existing reservation @booking', async ({
    page,
    request,
  }) => {
    await reserveViaApi(request, {
      tenantId: TENANT_A,
      userId: OTHER_STUDENT,
      resourceName: 'Study Room 101',
      from: 'tomorrow 10:00',
      to: 'tomorrow 11:00',
    });
    await openHomePage(page);

    await reserveThroughUi(page, 'Study Room 101', 'tomorrow 11:00', 'tomorrow 12:00');

    await expectBookingWithStatus(page, 'tomorrow 11:00', 'tomorrow 12:00', 'PENDING');
  });

  const invalidWindows = [
    { start: '', end: '', message: 'Start time and end time are both required.' },
    {
      start: 'yesterday 10:00',
      end: 'yesterday 11:00',
      message: 'Start time must be in the future.',
    },
    {
      start: 'tomorrow 11:00',
      end: 'tomorrow 10:00',
      message: 'Start time must be before end time.',
    },
    {
      start: 'tomorrow 10:00',
      end: 'tomorrow 10:00',
      message: 'Start time must be before end time.',
    },
  ];
  for (const { start, end, message } of invalidWindows) {
    test(`Student is told what is wrong with an invalid time window: "${start || '(empty)'}" to "${end || '(empty)'}" @validation`, async ({
      page,
      request,
    }) => {
      await openHomePage(page);

      const form = await reserveThroughUi(page, 'Study Room 101', start, end);

      await expect(form.getByRole('alert')).toHaveText(message);
      await expect(form).toBeVisible();
      expect(await countReservations(request, TENANT_A, STUDENT)).toBe(0);
    });
  }
});

test.describe('Rule: A resource cannot be double-booked', () => {
  test('Student receives a conflict alert on an exact double-booking @conflict', async ({
    page,
    request,
  }) => {
    await reserveViaApi(request, {
      tenantId: TENANT_A,
      userId: OTHER_STUDENT,
      resourceName: '3D Printer',
      from: 'tomorrow 14:00',
      to: 'tomorrow 15:00',
    });
    await openHomePage(page);

    const form = await reserveThroughUi(page, '3D Printer', 'tomorrow 14:00', 'tomorrow 15:00');

    await expect(form.getByRole('alert')).toHaveText(CONFLICT_MESSAGE);
    await expect(form).toBeVisible();
    await expect(bookingsList(page).getByRole('listitem')).toHaveCount(0);
    expect(await countReservations(request, TENANT_A, STUDENT)).toBe(0);
  });

  test('Student receives a conflict alert on a partially overlapping booking @conflict', async ({
    page,
    request,
  }) => {
    await reserveViaApi(request, {
      tenantId: TENANT_A,
      userId: OTHER_STUDENT,
      resourceName: '3D Printer',
      from: 'tomorrow 14:00',
      to: 'tomorrow 15:00',
    });
    await openHomePage(page);

    const form = await reserveThroughUi(page, '3D Printer', 'tomorrow 14:30', 'tomorrow 15:30');

    await expect(form.getByRole('alert')).toHaveText(CONFLICT_MESSAGE);
    await expect(bookingsList(page).getByRole('listitem')).toHaveCount(0);
    expect(await countReservations(request, TENANT_A, STUDENT)).toBe(0);
  });

  test('A cancelled reservation frees its time window @conflict', async ({ page, request }) => {
    const blockingId = await reserveViaApi(request, {
      tenantId: TENANT_A,
      userId: OTHER_STUDENT,
      resourceName: 'Study Room 101',
      from: 'tomorrow 10:00',
      to: 'tomorrow 11:00',
    });
    await cancelViaApi(request, TENANT_A, OTHER_STUDENT, blockingId);
    await openHomePage(page);

    await reserveThroughUi(page, 'Study Room 101', 'tomorrow 10:00', 'tomorrow 11:00');

    await expectBookingWithStatus(page, 'tomorrow 10:00', 'tomorrow 11:00', 'PENDING');
  });
});

test.describe('Rule: Students can manage their own reservations', () => {
  test('Student with no reservations sees an empty list', async ({ page }) => {
    await openHomePage(page);

    await expect(page.getByText('You have no bookings yet.')).toBeVisible();
    await expect(bookingsList(page).getByRole('listitem')).toHaveCount(0);
  });

  test('Student cancels a reservation @booking', async ({ page, request }) => {
    await reserveViaApi(request, {
      tenantId: TENANT_A,
      userId: STUDENT,
      resourceName: 'Study Room 101',
      from: 'tomorrow 10:00',
      to: 'tomorrow 11:00',
    });
    await openHomePage(page);
    const row = await expectBookingWithStatus(page, 'tomorrow 10:00', 'tomorrow 11:00', 'PENDING');

    await row.getByRole('button', { name: 'Cancel reservation' }).click();

    await expect(row.getByText('CANCELLED', { exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Cancel reservation' })).toBeDisabled();
  });
});

test.describe('Rule: Each campus only sees its own data', () => {
  test("Student does not see another campus's resources @tenant-isolation", async ({ page }) => {
    await openHomePage(page);

    await expect(resourceCard(page, 'Study Room 101')).toBeVisible();
    await expect(resourceCard(page, 'Other Tenant Room')).toHaveCount(0);
  });

  test("A student of another campus sees only that campus's resources @tenant-isolation", async ({
    page,
  }) => {
    await openHomePage(page, TENANT_B, STUDENT);

    await expect(resourceNames(page)).toHaveText(['Other Tenant Room']);
  });

  test('Reservations from another campus are not visible @tenant-isolation', async ({
    page,
    request,
  }) => {
    await reserveViaApi(request, {
      tenantId: TENANT_B,
      userId: STUDENT,
      resourceName: 'Other Tenant Room',
      from: 'tomorrow 10:00',
      to: 'tomorrow 11:00',
    });
    await openHomePage(page);

    await expect(page.getByText('You have no bookings yet.')).toBeVisible();
    await expect(bookingsList(page).getByRole('listitem')).toHaveCount(0);
  });
});

test.describe('Rule: Students must sign in', () => {
  test('A visitor sees only the sign-in form @auth', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('form', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Resources' })).toHaveCount(0);
  });

  test('A wrong password is rejected without revealing any data @auth', async ({ page }) => {
    await page.goto('/');
    const form = page.getByRole('form', { name: 'Sign in' });

    await form.getByLabel('Tenant ID').fill(TENANT_A);
    await form.getByLabel('Username').fill(STUDENT);
    await form.getByLabel('Password').fill('not-the-password');
    await form.getByRole('button', { name: 'Sign in' }).click();

    await expect(form.getByRole('alert')).toHaveText('Invalid tenant, username or password.');
    await expect(form.getByLabel('Password')).toHaveValue('');
    await expect(page.getByRole('heading', { name: 'Resources' })).toHaveCount(0);
  });

  test('Signing out returns to the sign-in form @auth', async ({ page }) => {
    await openHomePage(page);
    await expect(page.getByText(`Signed in as ${STUDENT}`)).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();

    await expect(page.getByRole('form', { name: 'Sign in' })).toBeVisible();
    await expect(resourceNames(page)).toHaveCount(0);
  });
});
