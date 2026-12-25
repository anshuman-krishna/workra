import { expect, inSight, signIn, test } from './fixtures';

test('the clock survives a reload, shows in every tab and ends up in the log', async ({ page, context, crew, room }) => {
  await signIn(page, crew.owner, `/rooms/${room.id}`);
  const form = page.getByRole('form', { name: 'start the timer' });
  await form.getByRole('button', { name: 'start' }).click();
  await expect(form.getByRole('alert')).toBeVisible();
  await form.getByLabel('what are you about to do?').fill('polish the lens');
  await expect(form.getByLabel('room')).toHaveValue(room.id);
  await form.getByRole('button', { name: 'start' }).click();

  const running = page.getByRole('region', { name: 'running timer' });
  await expect(running).toContainText('polish the lens');
  await page.reload();
  await expect(running.getByTestId('elapsed')).toHaveText(/^0:00:(0[2-9]|[1-5]\d)$/);

  const tab = await context.newPage();
  await tab.goto('/today');
  await expect(tab.getByRole('region', { name: 'running timer' })).toContainText(room.name);

  await running.getByRole('button', { name: 'stop' }).click();
  await page.getByLabel('what came of it?').fill('clear as day');
  await page.getByRole('button', { name: 'stop and save' }).click();
  await expect(running).toHaveCount(0);
  await expect(page.getByText('saved, less than a minute')).toBeVisible();
  await expect(tab.getByRole('region', { name: 'running timer' })).toHaveCount(0);
  const log = tab.getByRole('listitem').filter({ hasText: 'polish the lens' }).first();
  await expect(log).toContainText('clear as day');
});

test('the work ends when stop is pressed, however slow the note or bad the connection', async ({ page, context, crew, room }) => {
  const running = page.getByRole('region', { name: 'running timer' });
  const save = page.getByRole('button', { name: 'stop and save' });
  const startAndStop = async (intent: string) => {
    await page.getByLabel('what are you about to do?').fill(intent);
    await page.getByRole('button', { name: 'start' }).click();
    await running.getByRole('button', { name: 'stop' }).click();
    await expect(save).toBeVisible();
    return Date.now();
  };
  const lastEnd = async () => {
    const { sessions } = await crew.owner.api<{ sessions: { endTime: string }[] }>(
      'GET',
      `/rooms/${room.id}/sessions`,
    );
    return Date.parse(sessions[0].endTime);
  };
  await signIn(page, crew.owner, `/rooms/${room.id}`);

  const note = await startAndStop('trim the wick');
  await page.waitForTimeout(1500);
  await save.click();
  await expect(running).toHaveCount(0);
  expect(await lastEnd()).toBeLessThanOrEqual(note);

  const tunnel = await startAndStop('wind the clockwork');
  await context.setOffline(true);
  await save.click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('could not reach the server');
  await context.setOffline(false);
  // long enough for a press that was held back to go out by itself.
  await page.waitForTimeout(1500);
  await expect(running).toBeVisible();
  await save.click();
  await expect(running).toHaveCount(0);
  expect(await lastEnd()).toBeLessThanOrEqual(tunnel);
});

test('without a connection a page says so, and catches up once there is one', async ({ page, context, crew, room }) => {
  const lastWeek = Date.now() - 7 * 86_400_000;
  await crew.collaborator.api('POST', '/sessions', {
    roomId: room.id,
    intent: 'count the steps',
    startTime: new Date(lastWeek).toISOString(),
    endTime: new Date(lastWeek + 1000).toISOString(),
  });
  await signIn(page, crew.collaborator, '/timesheet?week=2026-13-45');
  await expect(page.getByText('this week', { exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'earlier' }).click();
  await expect(page.getByText('no connection. this loads by itself once there is one')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'count the steps' }).first()).toBeVisible();
});

test('time can be written in by hand, changed and taken out, and the entry remembers', async ({ page, crew, room }) => {
  await signIn(page, crew.owner, '/timesheet');
  // last week has all of its days behind it, whatever day this runs.
  await page.getByRole('button', { name: 'earlier' }).click();
  await expect(page).toHaveURL(/week=/);
  await page.getByRole('button', { name: /^tue/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('room').selectOption({ label: room.name });
  await dialog.getByLabel('from').fill('22:30');
  await dialog.getByLabel('to', { exact: true }).fill('00:15');
  await expect(dialog).toContainText('1h 45m, ending the next day');
  await dialog.getByLabel('to', { exact: true }).fill('23:45');
  await dialog.getByLabel('what was it for?').fill('oil the hinges');
  await dialog.getByRole('button', { name: 'add entry' }).click();
  await expect(dialog).toHaveCount(0);

  const row = page.getByRole('row').filter({ hasText: room.name });
  await expect(row.getByRole('cell')).toHaveText(['', '1h 15m', '', '', '', '', '', '1h 15m']);

  await page.getByRole('button', { name: 'oil the hinges' }).click();
  await dialog.getByLabel('to', { exact: true }).fill('23:00');
  await dialog.getByRole('button', { name: 'save changes' }).click();
  await expect(row.getByRole('cell').last()).toHaveText('30m');

  await page.getByRole('button', { name: 'oil the hinges' }).click();
  await expect(dialog.getByRole('heading', { name: 'history' })).toBeVisible();
  await expect(dialog).toContainText(/end: .*23:45 .*23:00/);
  await dialog.getByRole('button', { name: 'delete entry' }).click();
  await dialog.getByRole('button', { name: 'really delete it?' }).click();
  await expect(page.getByRole('button', { name: 'oil the hinges' })).toHaveCount(0);
  await expect(row).toHaveCount(0);
});

test('on a small phone the button and every field can be seen, and why an entry is refused', async ({ page, crew, room }) => {
  const yesterday = new Date(Date.now() - 86_400_000);
  await crew.collaborator.api('POST', '/sessions', {
    roomId: room.id,
    intent: 'sweep the gallery',
    startTime: yesterday.toISOString(),
    endTime: new Date(yesterday.getTime() + 1000).toISOString(),
  });
  await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page, crew.collaborator, '/timesheet');
  await page.getByRole('button', { name: 'add time' }).click();
  const dialog = page.getByRole('dialog');
  await inSight(dialog.getByRole('button', { name: 'add entry' }));
  for (const field of await dialog.locator('input:visible, textarea, select').all()) {
    await field.focus();
    await inSight(field);
  }
  await dialog.getByLabel('day').fill(yesterday.toLocaleDateString('sv'));
  await dialog.getByLabel('from').fill('00:00');
  await dialog.getByLabel('to', { exact: true }).fill('23:59');
  await dialog.getByLabel('what was it for?').fill('sweep it again');
  await dialog.getByRole('button', { name: 'add entry' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(/^that overlaps with/);
  await expect(dialog.getByRole('alert')).toBeInViewport({ ratio: 1 });
});
