import { randomInt, randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import {
  expect,
  request,
  test as base,
  type BrowserContext,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from '@playwright/test';

export { expect };

export const PASSWORD = 'demo-workspace';

// who the seed puts in "Harbour ferries website".
export const SEEDED = {
  owner: 'ines@example.com',
  collaborator: 'marta@example.com',
  client: 'teresa@example.com',
};

const somewhere = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

export interface Person {
  name: string;
  email: string;
  // the api as this person, to set the scene. what a test is about happens on the page.
  api: <T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: object) => Promise<T>;
}

async function signUp(origin: string, name: string) {
  const http = await request.newContext({
    baseURL: origin,
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: { 'x-forwarded-for': somewhere() },
  });
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.com`;
  let token = '';
  const person: Person = {
    name,
    email,
    async api<T>(method: string, path: string, data?: object) {
      const res = await http.fetch(`/api/v1${path}`, {
        method,
        data,
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()} ${await res.text()}`);
      return (res.status() === 204 ? undefined : await res.json()) as T;
    },
  };
  ({ accessToken: token } = await person.api<{ accessToken: string }>('POST', '/auth/signup', {
    name,
    email,
    password: PASSWORD,
  }));
  return { person, http };
}

type Role = 'owner' | 'collaborator' | 'client';

// inside the window, and not behind the clock or anything else.
export const inSight = (what: Locator) =>
  expect
    .poll(() =>
      what.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const middle = document.elementFromPoint(left + width / 2, top + height / 2);
        return top >= 0 && top + height <= innerHeight && element.contains(middle);
      }),
    )
    .toBe(true);

// what browsers say about things that aren't wrong with a page
const NOT_OURS = new RegExp(
  [
    '^Failed to load resource', // refused requests are part of the app, and so is
    'ERR_INTERNET_DISCONNECTED$', // a lost connection
    'GPU stall due to ReadPixels', // taking a screenshot of a drawing
    'software WebGL', // drawing without a graphics chip
    'Failed to create WebGL context', // firefox, which doesn't even try
    'WebGL context was lost', // which one of the tests does on purpose
    'classified as a bounce tracker', // firefox, about localhost
    'not cross-origin isolated because', // safari, about a header nobody here needs
    'WebSocket is closed before the connection', // safari, when a page is left while it connects
    'Layout was forced before the page', // firefox, when a test looks at a page this early
  ].join('|'),
);

export interface Options {
  api: string;
}

interface WorkerFixtures extends Options {
  crew: Record<Role, Person>;
}

interface TestFixtures {
  // a room with all three of them in it, made for this test.
  room: { id: string; name: string };
  // a browser of somebody else's, held to the same standard as the test's own.
  elsewhere: (options?: BrowserContextOptions) => Promise<Page>;
  watch: (context: BrowserContext) => void;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  api: ['', { option: true, scope: 'worker' }],

  // one worker runs one test at a time, so nobody finds their clock taken.
  crew: [
    async ({ api }, use) => {
      const [owner, collaborator, client] = await Promise.all([
        signUp(api, 'Olga'),
        signUp(api, 'Carl'),
        signUp(api, 'Clara'),
      ]);
      await use({ owner: owner.person, collaborator: collaborator.person, client: client.person });
      await Promise.all([owner, collaborator, client].map(({ http }) => http.dispose()));
    },
    { scope: 'worker' },
  ],

  room: async ({ crew }, use) => {
    const { room } = await crew.owner.api<{ room: { id: string; name: string } }>('POST', '/rooms', {
      name: `Lighthouse ${randomUUID().slice(0, 4)}`,
    });
    for (const role of ['collaborator', 'client'] as const) {
      const { invite } = await crew.owner.api<{ invite: { code: string } }>(
        'POST',
        `/rooms/${room.id}/invites`,
        { role },
      );
      await crew[role].api('POST', '/rooms/join', { code: invite.code });
    }
    await use(room);
  },

  // a script error, something the browser blocked or a 500 fails whatever test it happens
  // in. refusals are part of the app and so is a lost connection, and chrome logs those too.
  watch: [
    async ({ context }, use) => {
      const complaints: string[] = [];
      const watch = (watched: BrowserContext) => {
        watched.on('weberror', (e) => complaints.push(String(e.error())));
        watched.on('console', (m) => {
          if (!['error', 'warning'].includes(m.type())) return;
          if (NOT_OURS.test(m.text())) return;
          complaints.push(m.text());
        });
        watched.on('response', (r) => {
          if (r.status() >= 500) complaints.push(`${r.status()} from ${r.url()}`);
        });
      };
      watch(context);
      await use(watch);
      expect(complaints).toEqual([]);
    },
    { auto: true },
  ],

  elsewhere: async ({ browser, watch }, use) => {
    const opened: BrowserContext[] = [];
    await use(async (options) => {
      const context = await browser.newContext(options);
      opened.push(context);
      watch(context);
      return context.newPage();
    });
    await Promise.all(opened.map((context) => context.close()));
  },

  extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': somewhere() }),
});

// asks for a page and signs in on the way to it.
export async function signIn(page: Page, who: Person | string, to = '/today') {
  await page.goto(to);
  await page.getByLabel('email').fill(typeof who === 'string' ? who : who.email);
  await page.getByLabel('password').fill(PASSWORD);
  await page.getByRole('button', { name: 'sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'pages' })).toBeVisible();
  const { pathname, search } = new URL(page.url());
  expect(pathname + search).toBe(to);
}

// waits for the page to finish, then looks for text that's hard to read, controls without a
// name and anything that pushes the page wider than the screen.
export async function readsWell(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('loading', { exact: true })).toHaveCount(0);
  const { pathname } = new URL(page.url());
  const spill = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(spill, `${pathname} scrolls sideways`).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const wrong: string[] = [];
  for (const { id, nodes } of violations) {
    for (const { html, target } of nodes) {
      // half of a button may just be under the bar at the bottom. then it isn't once one scrolls
      const small = id === 'target-size' && typeof target[0] === 'string' ? target[0] : null;
      if (small) {
        await page.locator(small).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const again = await new AxeBuilder({ page }).include(small).withRules(['target-size']).analyze();
        if (again.violations.length === 0) continue;
      }
      wrong.push(`${pathname} ${id}: ${html}`);
    }
  }
  expect(wrong).toEqual([]);
}
