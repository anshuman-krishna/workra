import { env } from '../config/env.js';
import { localStorage } from './local.adapter.js';
import { s3Storage } from './s3.adapter.js';

export interface Storage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  // a short-lived link that needs no session. relative when the api serves the bytes itself.
  link(key: string, filename: string): Promise<{ url: string; expiresAt: Date }>;
}

export const storage: Storage = env.STORAGE_DRIVER === 's3' ? s3Storage() : localStorage;
