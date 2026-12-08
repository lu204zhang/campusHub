import { expect, type APIRequestContext, type Page } from '@playwright/test';

interface Account {
  tenantId: string;
  username: string;
  password: string;
}

/** Matches the accounts src/test/e2e-server.ts seeds into its in-memory database. */
const E2E_PASSWORD = process.env.E2E_USER_PASSWORD ?? 'e2e-only-password';

function e2eAccount(tenantId: string, username: string): Account {
  return { tenantId, username, password: E2E_PASSWORD };
}

/**
 * Signs in through the real sign-in form and waits until the signed-in view is shown.
 * `timeout` allows for a sleeping free-tier API to start (live runs).
 */
async function signIn(page: Page, account: Account, timeout?: number): Promise<void> {
  const form = page.getByRole('form', { name: 'Sign in' });
  await expect(form).toBeVisible();
  await form.getByLabel('Tenant ID').fill(account.tenantId);
  await form.getByLabel('Username').fill(account.username);
  await form.getByLabel('Password').fill(account.password);
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible(
    timeout === undefined ? {} : { timeout },
  );
}

/** Signs in through POST /auth/login and returns the Authorization header for API calls. */
async function apiAuthHeaders(
  request: APIRequestContext,
  apiBaseUrl: string,
  account: Account,
): Promise<Record<string, string>> {
  const response = await request.post(`${apiBaseUrl}/auth/login`, { data: account });
  expect(response.status(), 'sign-in through the API').toBe(200);
  const body: unknown = await response.json();
  if (typeof body !== 'object' || body === null || !('token' in body)) {
    throw new Error('The API did not return a token.');
  }
  return { Authorization: `Bearer ${String(body.token)}` };
}

export { apiAuthHeaders, e2eAccount, signIn, type Account };
