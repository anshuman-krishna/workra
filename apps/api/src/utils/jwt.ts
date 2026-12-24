import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const ALGORITHM = 'HS256';
const ISSUER = 'workra';
const AUDIENCE = 'workra-api';

export interface AccessToken {
  userId: string;
  // the sign-in this token belongs to. revoking that sign-in kills the token too.
  sessionId: string;
  expiresAt: number;
}

export function signAccessToken(userId: string, sessionId: string): string {
  return jwt.sign({ sid: sessionId }, env.ACCESS_TOKEN_SECRET, {
    algorithm: ALGORITHM,
    issuer: ISSUER,
    audience: AUDIENCE,
    subject: userId,
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  });
}

export function verifyAccessToken(token: string): AccessToken {
  const claims = jwt.verify(token, env.ACCESS_TOKEN_SECRET, {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  if (typeof claims === 'string' || !claims.sub || !claims.exp || typeof claims.sid !== 'string') {
    throw new Error('malformed access token');
  }
  return { userId: claims.sub, sessionId: claims.sid, expiresAt: claims.exp * 1000 };
}
