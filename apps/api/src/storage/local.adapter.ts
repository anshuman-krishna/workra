import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { safeEqual, signFileLink } from '../utils/tokens.js';
import type { Storage } from './index.js';

export const localRoot = path.resolve(env.STORAGE_LOCAL_DIR);

function resolveKey(key: string): string {
  const full = path.resolve(localRoot, key);
  if (!full.startsWith(localRoot + path.sep)) throw new Error('storage key leaves the upload dir');
  return full;
}

export const localStorage: Storage = {
  async put(key, body) {
    const full = resolveKey(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, body);
  },

  async delete(key) {
    await rm(resolveKey(key), { force: true });
  },

  link(key, filename) {
    const exp = Math.floor(Date.now() / 1000) + env.STORAGE_SIGNED_URL_TTL;
    const query = new URLSearchParams({
      name: filename,
      exp: String(exp),
      sig: signFileLink(key, filename, exp),
    });
    return Promise.resolve({
      url: `/api/v1/files/local/${encodeURIComponent(key)}?${query.toString()}`,
      expiresAt: new Date(exp * 1000),
    });
  },
};

export function verifyLocalLink(key: string, name: string, exp: number, sig: string): boolean {
  return exp * 1000 > Date.now() && safeEqual(signFileLink(key, name, exp), sig);
}
