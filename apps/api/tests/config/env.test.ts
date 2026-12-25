import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SECRET = 'a'.repeat(48);

// the settings are read once, when the module loads.
async function load(settings: Record<string, string>) {
  vi.resetModules();
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
  return (await import('../../src/config/env.js')).env;
}

const said: string[] = [];
beforeEach(() => {
  said.length = 0;
  for (const level of ['warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((line: string) => void said.push(line));
  }
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('refused to start');
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('settings', () => {
  it('has to have a secret of its own', async () => {
    for (const secret of ['', 'short', 'replace_me_with_long_random_string']) {
      await expect(load({ ACCESS_TOKEN_SECRET: secret })).rejects.toThrow('refused to start');
      expect(said.at(-1)).toContain('at ACCESS_TOKEN_SECRET');
    }
    expect(said.at(-1)).toContain('still the one from the example');
  });

  it("takes version one's file, and says what in it does nothing now", async () => {
    const env = await load({
      NODE_ENV: 'development',
      ACCESS_TOKEN_SECRET: SECRET,
      REFRESH_TOKEN_SECRET: SECRET,
      ACCESS_TOKEN_TTL: '15m',
      REFRESH_TOKEN_TTL: '7d',
      COOKIE_DOMAIN: '',
      AI_MAX_TOKENS: '400',
      STORAGE_LOCAL_DIR: './uploads',
      STORAGE_SIGNED_URL_TTL: '900',
    });
    expect(env).toMatchObject({
      STORAGE_LOCAL_DIR: './uploads',
      STORAGE_SIGNED_URL_TTL: 900,
      SESSION_TTL_DAYS: 14,
    });
    expect(env.COOKIE_DOMAIN).toBeUndefined();
    expect(said).toEqual([
      'ACCESS_TOKEN_TTL does nothing any more, it is ACCESS_TOKEN_TTL_MINUTES now',
      'REFRESH_TOKEN_TTL does nothing any more, it is SESSION_TTL_DAYS now',
      'REFRESH_TOKEN_SECRET does nothing any more',
      'AI_MAX_TOKENS does nothing any more',
    ]);
  });

  it('keeps the sign-in cookie to https, but for a build on one\'s own machine', async () => {
    const needsHttps = async (NODE_ENV: string, WEB_ORIGIN: string) => {
      await load({ ACCESS_TOKEN_SECRET: SECRET, NODE_ENV, WEB_ORIGIN });
      return (await import('../../src/config/env.js')).cookieNeedsHttps;
    };
    expect(await needsHttps('production', 'https://app.example.com')).toBe(true);
    expect(await needsHttps('production', 'http://app.example.com')).toBe(true);
    expect(await needsHttps('production', 'http://localhost.example.com')).toBe(true);
    expect(await needsHttps('production', 'https://localhost')).toBe(true);
    expect(await needsHttps('production', 'http://localhost:3000')).toBe(false);
    expect(await needsHttps('development', 'http://192.168.1.20:3000')).toBe(false);
  });

  it('names what is missing for s3', async () => {
    await expect(load({ ACCESS_TOKEN_SECRET: SECRET, STORAGE_DRIVER: 's3' })).rejects.toThrow();
    for (const name of ['STORAGE_BUCKET', 'STORAGE_ACCESS_KEY', 'STORAGE_SECRET_KEY']) {
      expect(said[0]).toContain(`at ${name}`);
    }
  });
});
