import { expect, signIn, test } from './fixtures';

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
  await expect(tab.getByRole('region', { name: 'running timer' })).toHaveCount(0);
  const log = tab.getByRole('listitem').filter({ hasText: 'polish the lens' }).first();
  await expect(log).toContainText('clear as day');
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
