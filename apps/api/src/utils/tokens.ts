import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { INVITE_ALPHABET, INVITE_CODE_LENGTH } from '@workra/shared';
import { env } from '../config/env.js';

export const randomToken = () => randomBytes(32).toString('base64url');

// for tokens with enough entropy that a fast hash is fine: refresh secrets, invite codes,
// share links. passwords go through bcrypt.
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

// download links are signed with their own key, so a leaked link signature says nothing
// about the key that signs access tokens.
const fileKey = createHmac('sha256', env.ACCESS_TOKEN_SECRET).update('workra/file-links').digest();

export function signFileLink(key: string, name: string, expires: number): string {
  return createHmac('sha256', fileKey).update(JSON.stringify([key, name, expires])).digest('hex');
}
