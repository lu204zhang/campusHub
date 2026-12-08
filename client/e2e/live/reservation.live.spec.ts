import { expect, test, type Locator, type Page } from '@playwright/test';

import { signIn } from '../support/session.ts';

// Live confirmation that a reservation can be created through the public web interface.
// The account is seeded into the production database with `npm run seed` (see docs/deployment.md).
const LIVE_PASSWORD = process.env.LIVE_PASSWORD ?? '';
const LIVE_ACCOUNT = {
  tenantId: process.env.LIVE_TENANT_ID ?? 'tenant-a',
  username: process.env.LIVE_USERNAME ?? 'student-1',
  password: LIVE_PASSWORD,
};
const API_STARTUP_TIMEOUT_MS = 90_000;
const SLOT_ATTEMPTS = 3;

interface Slot {
  start: Date;
  end: Date;
}

// A random one-hour slot 30-300 days ahead, so repeated runs rarely collide.
function randomSlot(): Slot {
  const start = new Date();
  start.setDate(start.getDate() + 30 + Math.floor(Math.random() * 270));
  start.setHours(8 + Math.floor(Math.random() * 10), 0, 0, 0);
  return { start, end: new Date(start.getTime() + 60 * 60 * 1000) };
}

function toLocalInputValue(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function bookingRow(page: Page, slot: Slot): Promise<Locator> {
  // Format the range in the browser so it matches the app's own Intl formatting.
  const rangeText = await page.evaluate(
    ([start, end]) => {
      const formatter = new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      return `${formatter.format(new Date(start))} → ${formatter.format(new Date(end))}`;
    },
    [slot.start.toISOString(), slot.end.toISOString()] as const,
  );
  return page
    .getByRole('list', { name: 'My bookings' })
    .getByRole('listitem')
    .filter({ hasText: rangeText });
}

test.describe('Live deployment', () => {
  test.skip(LIVE_PASSWORD === '', 'Set LIVE_PASSWORD to the seeded account password to run.');

  test('a student signs in and creates a reservation through the public web interface', async ({
    page,
  }, testInfo) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'CampusHub' })).toBeVisible();

    await signIn(page, LIVE_ACCOUNT, API_STARTUP_TIMEOUT_MS);

    const bookableCard = page
      .getByRole('article')
      .filter({ has: page.getByRole('button', { name: 'Book', disabled: false }) })
      .first();
    await expect(bookableCard).toBeVisible({ timeout: API_STARTUP_TIMEOUT_MS });
    const resourceName = await bookableCard.getByRole('heading', { level: 3 }).innerText();

    let booked: Slot | undefined;
    for (let attempt = 1; attempt <= SLOT_ATTEMPTS && booked === undefined; attempt += 1) {
      const slot = randomSlot();
      await bookableCard.getByRole('button', { name: 'Book' }).click();
      const form = page.getByRole('form', { name: `Book ${resourceName}` });
      await form.getByLabel('Start time').fill(toLocalInputValue(slot.start));
      await form.getByLabel('End time').fill(toLocalInputValue(slot.end));
      await form.getByRole('button', { name: 'Confirm booking' }).click();

      // Success closes the form; a conflict shows an alert and keeps it open.
      await expect
        .poll(
          async () => !(await form.isVisible()) || (await form.getByRole('alert').isVisible()),
          { timeout: API_STARTUP_TIMEOUT_MS },
        )
        .toBe(true);
      if (await form.isVisible()) {
        await form.getByRole('button', { name: 'Cancel' }).click();
        continue;
      }
      booked = slot;
    }
    expect(booked, `booked a free slot within ${SLOT_ATTEMPTS} attempts`).toBeDefined();
    if (booked === undefined) {
      return;
    }

    const row = await bookingRow(page, booked);
    await expect(row).toBeVisible();
    await expect(row.getByText('PENDING', { exact: true })).toBeVisible();
    console.log(
      `Created a PENDING reservation for "${resourceName}" from ${booked.start.toISOString()} to ${booked.end.toISOString()} on ${page.url()}`,
    );
    await testInfo.attach('reservation-created', {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });

    // Leave the calendar free for the next run; this also checks cancellation end to end.
    await row.getByRole('button', { name: 'Cancel reservation' }).click();
    await expect(row.getByText('CANCELLED', { exact: true })).toBeVisible();
  });
});
