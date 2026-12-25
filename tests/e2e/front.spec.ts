import type { Page } from '@playwright/test';
import { contrastOf } from './contrast';
import { expect, test } from './fixtures';

const story = (page: Page) => page.locator('[data-scene]');
const goTo = (page: Page, top: number) =>
  page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), top);

async function arrive(page: Page) {
  await page.goto('/');
  // firefox doesn't draw without a graphics chip. the page is a plain one then, see below
  const draws = await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null);
  test.skip(!draws, 'this browser has no webgl here');
  await expect(page.locator('[data-drawn]')).toBeAttached({ timeout: 20_000 });
}

// walking takes a graphics chip, and a runner has none
async function walking(page: Page) {
  await arrive(page);
  test.skip((await story(page).getAttribute('data-scene')) !== 'live', 'this browser shows still pictures here');
}

// the statement's place on the screen, and the size it has without the walk
const statement = (page: Page) =>
  page.getByRole('article').evaluate((sheet: HTMLElement) => {
    const { top, width } = sheet.getBoundingClientRect();
    return { top, width, own: sheet.offsetWidth };
  });

test('the statement hangs at the end of the rooms, and is the real one when somebody gets there', async ({ page }) => {
  await walking(page);
  const far = await statement(page);
  expect(far.width).toBeGreaterThan(8);
  expect(far.width).toBeLessThan(far.own / 4);

  const height = await story(page).evaluate((element) => (element as HTMLElement).offsetHeight);
  const screen = page.viewportSize()!.height;
  let before = far.width;
  for (let top = 0; top < height - screen; top += screen / 2) {
    await goTo(page, top);
    await page.waitForTimeout(120);
    const { width } = await statement(page);
    expect(width).toBeGreaterThanOrEqual(before - 1);
    before = width;
  }
  await goTo(page, height - screen);
  await expect.poll(async () => (await statement(page)).width).toBeCloseTo(far.own, 0);
  await expect(page.getByRole('row', { name: /total/ }).last()).toBeInViewport();
});

test('nothing hangs over the page that comes after the rooms', async ({ page }) => {
  await arrive(page);
  const next = page.getByRole('heading', { name: 'one page for the day' });
  await next.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const covered = await next.evaluate((heading) => {
    const box = heading.getBoundingClientRect();
    const canvas = document.querySelector('canvas')!.getBoundingClientRect();
    return canvas.bottom > box.top + 1;
  });
  expect(covered).toBe(false);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the words can be read at every stop, ${colorScheme}`, async ({ page }) => {
    test.slow();
    await page.emulateMedia({ colorScheme });
    await arrive(page);
    // the picture fades in
    await page.waitForTimeout(900);
    // from where to where the words of a stop stay in their place
    const stops = await page.locator('[data-stop]').evaluateAll((all) =>
      (all as HTMLElement[]).map((stop) => {
        const top = stop.getBoundingClientRect().top + scrollY;
        return [top, top + stop.offsetHeight - innerHeight];
      }),
    );
    expect(stops).toHaveLength(4);
    const bad: string[] = [];
    for (const [index, [from, to]] of stops.entries()) {
      const title = page.locator('[data-stop] :is(h1, h2)').nth(index);
      for (const part of [0.06, 0.5, 0.88]) {
        await goTo(page, from + (to - from) * part);
        await page.waitForTimeout(500);
        const words = await contrastOf(page, '[data-stop] :is(h1, h2, p, a:last-child)');
        expect(words.map((one) => one.words)).toContain((await title.innerText()).slice(0, 40));
        for (const { words: text, ratio } of words) {
          if (ratio < 4.5) bad.push(`"${text}" ${ratio.toFixed(1)} to 1, stop ${index} at ${part}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
}

test('a phone on its side has no room for rooms, and gets them back when it is turned', async ({ page }) => {
  await arrive(page);
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: 740, height: 380 });
  await expect(story(page)).toHaveCount(0);
  const flat = await statement(page);
  expect(flat.width).toBeCloseTo(flat.own, 0);
  for (const name of ['the clock', 'the room', 'the end of the month']) {
    await page.getByRole('heading', { name, exact: true }).scrollIntoViewIfNeeded();
    expect(await contrastOf(page, 'h2')).not.toEqual([]);
  }
  await goTo(page, 0);
  await page.setViewportSize({ width, height });
  await expect(page.locator('[data-drawn]')).toBeAttached({ timeout: 20_000 });
});

test('the buttons at the start still work after coming back from the rooms', async ({ page }) => {
  await arrive(page);
  await goTo(page, page.viewportSize()!.height * 3);
  await page.waitForTimeout(400);
  await goTo(page, 0);
  await page.getByRole('link', { name: 'create an account' }).first().click();
  await expect(page).toHaveURL(/\/signup$/);
});

test('the clock on the page counts', async ({ page }) => {
  await arrive(page);
  const line = page.getByText('this page has been open for');
  await expect(line).toContainText(/0:00:0[2-9]/, { timeout: 8000 });
});

test('a browser that would be too slow gets still pictures', async ({ page }) => {
  await page.addInitScript(() => {
    // as it is without a graphics chip
    const canvas = HTMLCanvasElement.prototype;
    const real = Reflect.get(canvas, 'getContext') as (this: unknown, ...all: unknown[]) => unknown;
    Object.defineProperty(canvas, 'getContext', {
      value(this: HTMLCanvasElement, kind: string, wish?: WebGLContextAttributes) {
        return wish?.failIfMajorPerformanceCaveat ? null : real.call(this, kind, wish);
      },
    });
  });
  await arrive(page);
  await expect(story(page)).toHaveAttribute('data-scene', 'still');
  const { width, own } = await statement(page);
  expect(width).toBeCloseTo(own, 0);
});

test('a device that turns out too slow gets still pictures as well', async ({ page }) => {
  await page.addInitScript(() => {
    // every frame comes 80 ms after the one before
    const real = window.requestAnimationFrame.bind(window);
    let now = 0;
    window.requestAnimationFrame = (callback) => real(() => callback((now += 80)));
  });
  await arrive(page);
  await goTo(page, 0);
  await expect(async () => {
    await goTo(page, page.viewportSize()!.height * (1 + Math.random()));
    await expect(story(page)).toHaveAttribute('data-scene', 'still', { timeout: 300 });
  }).toPass({ timeout: 20_000 });
  const { width, own } = await statement(page);
  expect(width).toBeCloseTo(own, 0);
  await expect(page.getByRole('heading', { name: 'the clock' })).toBeVisible();
});

test('whoever asked for less motion gets still pictures', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    Object.assign(window, { asked: 0 });
    window.requestAnimationFrame = (callback) => {
      (window as unknown as { asked: number }).asked += 1;
      return real(callback);
    };
  });
  await arrive(page);
  await expect(story(page)).toHaveAttribute('data-scene', 'still');
  const { width, own } = await statement(page);
  expect(width).toBeCloseTo(own, 0);
  const asked = () => page.evaluate(() => (window as unknown as { asked: number }).asked);
  const before = await asked();
  await goTo(page, page.viewportSize()!.height * 2);
  await page.waitForTimeout(1200);
  expect((await asked()) - before).toBeLessThan(5);
});

test('without webgl it is a page like any other', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'the clock' })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(story(page)).toHaveCount(0);
  await expect(page.locator('canvas')).toBeHidden();
  const { width, own } = await statement(page);
  expect(width).toBeCloseTo(own, 0);
});

test('when the browser takes the drawing away, the words are still there', async ({ page }) => {
  await arrive(page);
  await page.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(story(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: /one room per client/ })).toBeVisible();
  const { width, own } = await statement(page);
  expect(width).toBeCloseTo(own, 0);
});
