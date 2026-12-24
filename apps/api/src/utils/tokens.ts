import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { INVITE_ALPHABET, INVITE_CODE_LENGTH } from '@workra/shared';
import { env } from '../config/env.js';

export const randomToken = () => randomBytes(32).toString('base64url');

// for tokens with enough entropy that a fast hash is fine: invite codes and share links.
// passwords go through bcrypt.
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export function inviteCode(): string {
  return Array.from(
    { length: INVITE_CODE_LENGTH },
    () => INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)],
  ).join('');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// every kind of signature gets its own key, so one that leaks says nothing about the others.
const keyFor = (use: string) =>
  createHmac('sha256', env.ACCESS_TOKEN_SECRET).update(`workra/${use}`).digest();
const fileKey = keyFor('file-links');
const refreshKey = keyFor('refresh-tokens');

// `<sign-in>.<turn>.<mac>`. the mac tells an old token of ours, which means a copy is going
// around, from a made up one, which means nothing.
export function signRefreshToken(sessionId: string, turn: number): string {
  const body = `${sessionId}.${turn}`;
  return `${body}.${createHmac('sha256', refreshKey).update(body).digest('base64url')}`;
}

export function readRefreshToken(token: string): { sessionId: string; turn: number } | null {
  const [sessionId, turn] = token.split('.');
  if (!/^\d{1,9}$/.test(turn ?? '')) return null;
  if (!safeEqual(token, signRefreshToken(sessionId, Number(turn)))) return null;
  return { sessionId, turn: Number(turn) };
}

export function signFileLink(key: string, name: string, expires: number): string {
  return createHmac('sha256', fileKey).update(JSON.stringify([key, name, expires])).digest('hex');
}
