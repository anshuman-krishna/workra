import type { Page } from '@playwright/test';
import { expect, readsWell, SEEDED, signIn, test } from './fixtures';

const ROOM = 'Harbour ferries website';
const TABS = ['', '/tasks', '/time', '/files', '/calendar', '/chat', '/people', '/report'];

async function openRoom(page: Page) {
  await page.getByRole('navigation', { name: 'pages' }).getByRole('link', { name: 'rooms' }).click();
  await page.getByRole('link', { name: ROOM }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ROOM);
  return new URL(page.url()).pathname;
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`what a stranger can open reads well, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const path of ['/', '/login', '/signup', '/nowhere', '/r/not-a-link']) {
      await page.goto(path);
      await readsWell(page);
    }
  });
}

test('a name in one endless word wraps, and the numbers beside it stay whole', async ({ page, crew, room }) => {
  // thirteen pages
  test.slow();
  const word = 'Donaudampfschifffahrtsgesellschaftskapitänswitwenrente';
  const here = `/rooms/${room.id}`;
  await crew.owner.api('PATCH', here, { name: word, hourlyRate: 6500 });
  await crew.owner.api('POST', `${here}/tasks`, { title: word, description: word.repeat(3) });
  await crew.owner.api('POST', '/sessions', {
    roomId: room.id,
    intent: word,
    startTime: new Date(Date.now() - 95 * 60_000).toISOString(),
    endTime: new Date(Date.now() - 60_000).toISOString(),
  });
  await signIn(page, crew.owner);
  for (const path of ['/today', '/timesheet', '/calendar', '/rooms', ...TABS.map((tab) => here + tab)]) {
    await page.goto(path);
    await readsWell(page);
  }

  await page.goto('/rooms');
  const rate = page.getByRole('row', { name: word }).getByRole('cell').last();
  await expect(rate).toContainText('65.00');
  const lines = await rate.evaluate((cell) => {
    const text = document.createRange();
    text.selectNodeContents(cell);
    return new Set(Array.from(text.getClientRects(), (rect) => rect.top)).size;
  });
  expect(lines).toBe(1);
});

test.describe('the seeded workspace', () => {
  test.skip(Boolean(process.env.E2E_URL), 'not in an installation of your own');

  for (const [role, email] of Object.entries(SEEDED)) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`every page of the ${role} reads well, ${colorScheme}`, async ({ page }) => {
        test.slow();
        await page.emulateMedia({ colorScheme });
        await signIn(page, email);
        const room = await openRoom(page);
        for (const path of [
          '/today',
          ...(role === 'client' ? [] : ['/timesheet', '/calendar']),
          '/rooms',
          '/account',
          ...[...TABS, ...(role === 'owner' ? ['/settings'] : [])].map((tab) => room + tab),
        ]) {
          await page.goto(path);
          await readsWell(page);
        }
      });
    }
  }

  test('a client gets the news and never hears about billing', async ({ page }) => {
    // what the page shows is one thing. this reads what the server sent as well.
    const told: string[] = [];
    page.on('response', async (res) => {
      if (!res.url().includes('/api/v1/') || !res.headers()['content-type']?.includes('json')) return;
      const body = await res.text().catch(() => '');
      if (/"billable":(true|false)|"(hourlyRate|rate|amount|subtotal)":\d/.test(body)) told.push(res.url());
    });
    await signIn(page, SEEDED.client);
    await expect(page.getByRole('heading', { name: 'what happened' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
    await expect(page.getByRole('form', { name: 'start the timer' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'pages' }).getByRole('link')).toHaveText(['today', 'rooms']);
    await page.goto('/timesheet');
    await expect(page.getByRole('heading', { name: 'no hours of your own' })).toBeVisible();

    const room = await openRoom(page);
    for (const tab of TABS) {
      await page.goto(room + tab);
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(ROOM);
      await expect(page.getByRole('main')).not.toContainText(/not billed|billable|per hour|an hour|€/i);
    }
    expect(told).toEqual([]);
  });

  test('the search finds a task and goes to it', async ({ page }) => {
    await signIn(page, SEEDED.collaborator);
    await page.getByRole('button', { name: 'search' }).click();
    await page.getByRole('combobox', { name: 'search rooms, tasks, time and files' }).fill('route map');
    await expect(page.getByRole('option', { name: /Route map/ }).first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/rooms\/\w+\//);
  });
});
