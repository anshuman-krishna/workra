import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, PASSWORD, readsWell, signIn, test } from './fixtures';

test('signing in leads to the page that was asked for, and lasts until signing out', async ({ page, crew, room }) => {
  const asked = `/rooms/${room.id}/time`;
  await page.goto(asked);
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent(asked)}`);
  await page.getByLabel('email').fill(crew.owner.email);
  await page.getByLabel('password').fill('not her password');
  await page.getByRole('button', { name: 'sign in' }).click();
  await expect(page.getByText('invalid email or password')).toBeVisible();

  await page.getByLabel('password').fill(PASSWORD);
  await page.getByRole('button', { name: 'sign in' }).click();
  await expect(page).toHaveURL(asked);
  await page.reload();
  await expect(page.getByRole('heading', { name: room.name })).toBeVisible();

  await page.getByRole('link', { name: crew.owner.name }).click();
  await page.getByRole('button', { name: 'sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto(asked);
  await expect(page).toHaveURL(`/login?next=${encodeURIComponent(asked)}`);
});

test('a password stays out of the address, however slow the scripts are', async ({ page, crew }) => {
  const scripts = Promise.withResolvers<void>();
  await page.route('**/_next/static/**/*.js', async (route) => {
    await scripts.promise;
    await route.continue();
  });
  await page.goto('/login', { waitUntil: 'commit' });
  await page.getByLabel('email').fill(crew.owner.email);
  await page.getByLabel('password').fill(PASSWORD);
  await page.getByLabel('password').press('Enter');
  const button = page.getByRole('button', { name: 'sign in' });
  await expect(button).toBeDisabled();
  await expect(page).toHaveURL('/login');
  scripts.resolve();
  await button.click();
  await expect(page).toHaveURL('/today');
});

test('a first day begins with a room', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('your name').fill('Nadia Brandt');
  await page.getByLabel('email').fill(`nadia-${randomUUID()}@example.com`);
  await page.getByLabel('password').fill('short');
  await page.getByRole('button', { name: 'create account' }).click();
  await expect(page.getByLabel('password')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('password').fill(PASSWORD);
  await page.getByRole('button', { name: 'create account' }).click();

  await expect(page.getByRole('heading', { name: 'start with a room' })).toBeVisible();
  await page.getByRole('link', { name: 'make a room' }).click();
  await page.getByLabel('who or what is it for?').fill('Bakery on the corner');
  await page.getByRole('button', { name: 'make the room' }).click();
  await expect(page).toHaveURL(/\/rooms\/\w+\/settings$/);
  await expect(page.getByRole('heading', { name: 'Bakery on the corner' })).toBeVisible();
  await expect(page.getByRole('form', { name: 'start the timer' })).toBeVisible();
});

test('the admin page is for whoever the script makes an admin, for as long as they are one', async ({ page, crew, room }) => {
  const { E2E_LOGS } = process.env;
  test.skip(!E2E_LOGS, 'needs to reach the database');
  const [MONGODB_URI] = /mongodb:\S+/.exec(await readFile(`${E2E_LOGS}-api.log`, 'utf8')) ?? [];
  const makeAdmin = (...args: string[]) =>
    promisify(execFile)('npm', ['run', 'make-admin', '-w', '@workra/api', '--', crew.client.email, ...args], {
      env: { ...process.env, MONGODB_URI, ACCESS_TOKEN_SECRET: 'the script has no use for this one' },
    });

  await signIn(page, crew.client, '/admin');
  const refused = page.getByRole('main').getByRole('alert');
  await expect(refused).toBeVisible();
  await makeAdmin();
  await page.reload();
  await expect(page.getByRole('cell', { name: room.name })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'pages' })).toContainText('admin');
  await readsWell(page);
  await makeAdmin('--remove');
  await page.reload();
  await expect(refused).toBeVisible();
});
