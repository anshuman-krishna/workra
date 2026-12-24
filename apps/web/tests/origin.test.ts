import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['http://localhost:4000', 'http://localhost:4000'],
  ['https://api.example.com/', 'https://api.example.com'],
  // what version one asked for.
  ['http://localhost:4000/api/v1', 'http://localhost:4000'],
  // the same address as the page.
  ['', ''],
])('an api at "%s" is asked at "%s"', async (given, origin) => {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_API_URL', given);
  expect((await import('../lib/origin')).API_ORIGIN).toBe(origin);
});
