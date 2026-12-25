import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, inSight, PASSWORD, signIn, test } from './fixtures';

const contents = async (page: Page, button: string) => {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button, exact: true }).click(),
  ]);
  // a mac may write an accent as a character of its own, and webkit on linux has no spaces
  return { name: file.suggestedFilename().normalize('NFC').replaceAll('_', ' '), text: await readFile(await file.path(), 'utf8') };
};

test('a file uploaded again becomes the next version, and both can be read', async ({ page, crew, room, elsewhere }) => {
  await signIn(page, crew.collaborator, `/rooms/${room.id}/files`);
  const upload = (text: string) =>
    page.getByLabel('files to upload').setInputFiles({
      name: 'plänen für den leuchtturm.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(text),
    });
  await upload('first draft');
  await expect(page.getByRole('button', { name: 'plänen für den leuchtturm.txt', exact: true })).toBeVisible();

  const client = await elsewhere();
  await signIn(client, crew.client, `/rooms/${room.id}/files`);
  await upload('second thoughts');
  // the client's list follows along.
  await client.getByRole('button', { name: 'version 2' }).click();
  await expect(client.getByRole('button', { name: 'plänen für den leuchtturm.txt', exact: true })).toHaveCount(1);
  expect(await contents(client, 'plänen für den leuchtturm.txt')).toEqual({
    name: 'plänen für den leuchtturm.txt',
    text: 'second thoughts',
  });
  expect((await contents(client, 'version 1')).text).toBe('first draft');
});

test('a message arrives in the other browser by itself, and leaves when it is taken back', async ({ page, crew, room, elsewhere }) => {
  await signIn(page, crew.client, `/rooms/${room.id}/chat`);
  const owner = await elsewhere();
  await signIn(owner, crew.owner, `/rooms/${room.id}/chat`);
  await expect(owner.getByText('nobody has said anything yet.')).toBeVisible();

  await page.getByLabel('message', { exact: true }).fill('the lamp went out at four');
  await page.getByRole('button', { name: 'send' }).click();
  const heard = owner.getByRole('log').getByText('the lamp went out at four');
  await expect(heard).toBeVisible();
  await owner.getByLabel('message', { exact: true }).fill('on my way');
  await owner.getByLabel('message', { exact: true }).press('Enter');
  await expect(page.getByRole('log').getByText('on my way')).toBeVisible();

  const remove = page.getByRole('button', { name: 'delete this message' });
  await remove.click();
  await remove.click();
  await expect(heard).toHaveCount(0);
});

test('an invite lets one person in, once, and removing them ends it on the spot', async ({ page, crew, room, elsewhere }) => {
  await signIn(page, crew.owner, `/rooms/${room.id}/people`);
  await page.getByLabel('as a').selectOption('client');
  await page.getByRole('button', { name: 'make a link' }).click();
  await inSight(page.getByText('or read out the code'));
  const link = await page.getByText('/join/').innerText();

  const guest = await elsewhere();
  await guest.goto(link);
  await expect(guest.getByText('your invite opens right after')).toBeVisible();
  await guest.getByRole('link', { name: 'create an account' }).click();
  await expect(guest.getByText('your invite opens right after')).toBeVisible();
  await guest.getByLabel('your name').fill('Greta Holm');
  await guest.getByLabel('email').fill(`greta-${randomUUID()}@example.com`);
  await guest.getByLabel('password').fill(PASSWORD);
  await guest.getByRole('button', { name: 'create account' }).click();
  await expect(guest.getByText('is inviting you in as a client')).toBeVisible();
  await guest.getByRole('button', { name: 'go in' }).click();
  await expect(guest.getByRole('navigation', { name: 'in this room' })).toBeVisible();

  const second = await elsewhere();
  await signIn(second, crew.client, new URL(link).pathname);
  await expect(second.getByRole('heading', { name: "this invite doesn't work" })).toBeVisible();
  await expect(second.getByRole('button', { name: 'go in' })).toHaveCount(0);

  const remove = page.getByRole('button', { name: 'remove Greta Holm' });
  await remove.click();
  await remove.click();
  await expect(guest.getByRole('heading', { name: 'not one of your rooms' })).toBeVisible();
  await expect(guest.getByRole('navigation', { name: 'in this room' })).toHaveCount(0);
});

test('a page that is asked to slow down waits, and goes on by itself', async ({ page, crew, room }) => {
  await crew.owner.api('POST', `/rooms/${room.id}/tasks`, { title: 'replace the bulb' });
  let asked = 0;
  await page.route(`**/api/v1/rooms/${room.id}/tasks`, async (route) => {
    const response = await route.fetch();
    asked += 1;
    if (asked > 1) return route.fulfill({ response });
    return route.fulfill({
      status: 429,
      headers: { ...response.headers(), 'retry-after': '2' },
      json: { error: { code: 'rate_limited', message: 'too many requests, slow down' } },
    });
  });
  await signIn(page, crew.owner, `/rooms/${room.id}/tasks`);
  await expect(page.getByText('too many requests, slow down. trying again')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'replace the bulb, done' })).toBeVisible();
});

test('tasks move, and an archived room only reads', async ({ page, crew, room, elsewhere }) => {
  await signIn(page, crew.owner, `/rooms/${room.id}/tasks`);
  await page.getByLabel('new task').fill('replace the bulb');
  await page.getByRole('button', { name: 'add' }).click();
  const box = page.getByRole('checkbox', { name: 'replace the bulb, done' });
  const finished = page.getByRole('heading', { name: 'done', exact: true });
  await box.click();
  await expect(finished).toBeVisible();
  await expect(box).toBeChecked();
  await box.click();
  await expect(finished).toHaveCount(0);

  const helper = await elsewhere();
  await signIn(helper, crew.collaborator, `/rooms/${room.id}/tasks`);
  await expect(helper.getByLabel('new task')).toBeVisible();
  await page.getByRole('link', { name: 'settings' }).click();
  await page.getByRole('button', { name: 'archive the room' }).click();
  await expect(page.getByRole('button', { name: 'bring it back' })).toBeVisible();
  await expect(helper.getByText('archived. you can still read all of it')).toBeVisible();
  await expect(helper.getByLabel('new task')).toHaveCount(0);
});
