import { readFile } from 'node:fs/promises';
import { expect, signIn, test } from './fixtures';

const lastMonth = (day: number, time: string) => {
  const now = new Date();
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(now.getFullYear(), now.getMonth() - 1, day, hours, minutes).toISOString();
};

test('a statement adds up, on paper and behind a link that can be turned off', async ({ page, crew, room, elsewhere }) => {
  await crew.owner.api('PATCH', `/rooms/${room.id}`, { hourlyRate: 6000, currency: 'EUR', taxPercent: 20 });
  const entry = (intent: string, from: string, to: string, billable = true) =>
    crew.owner.api('POST', '/sessions', {
      roomId: room.id,
      intent,
      billable,
      startTime: lastMonth(10, from),
      endTime: lastMonth(10, to),
    });
  await entry('paint the gallery', '09:00', '10:30');
  await entry('mend the foghorn', '14:00', '14:45');
  await entry('tea with the keeper', '15:00', '15:30', false);

  await signIn(page, crew.owner, `/rooms/${room.id}/report`);
  await page.getByRole('button', { name: 'last month' }).click();
  const statement = page.getByRole('article');
  await expect(statement).toContainText('paint the gallery');
  // two and a quarter hours at 60, and a fifth on top.
  for (const text of ['€135.00', '€27.00', '€162.00', '2h 45m', 'not billed']) {
    await expect(statement).toContainText(text);
  }

  const saved = async (button: string) => {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: button, exact: true }).click(),
    ]);
    return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
  };
  const pdf = await saved('download pdf');
  expect(pdf.name).toMatch(/\.pdf$/);
  expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  const csv = await saved('csv');
  expect(csv.name).toMatch(/\.csv$/);
  expect(csv.bytes.toString().trim().split('\n')).toHaveLength(4);

  await page.getByRole('button', { name: 'share a link' }).click();
  await page.getByLabel('include rates and amounts').check();
  await page.getByRole('button', { name: 'make the link' }).click();
  const link = await page.getByTestId('share-url').innerText();
  await page.getByRole('button', { name: 'close' }).click();

  const reader = await elsewhere();
  await reader.goto(link);
  await expect(reader.getByRole('article')).toContainText('€162.00');
  const [printed] = await Promise.all([
    reader.waitForEvent('download'),
    reader.getByRole('link', { name: 'download pdf' }).click(),
  ]);
  expect((await readFile(await printed.path())).subarray(0, 5).toString()).toBe('%PDF-');

  await page.getByRole('button', { name: 'turn off' }).click();
  await expect(page.getByRole('button', { name: 'turn off' })).toHaveCount(0);
  await reader.reload();
  await expect(reader.getByRole('heading', { name: "this link doesn't work" })).toBeVisible();
  await expect(reader.getByRole('article')).toHaveCount(0);
});
