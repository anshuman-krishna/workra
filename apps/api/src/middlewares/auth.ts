import type { RequestHandler } from 'express';
import { AuthSession } from '../models/auth-session.model.js';
import { User } from '../models/user.model.js';
import { verifyAccessToken, type AccessToken } from '../utils/jwt.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { env } from '../config/env.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      // both set by requireAuth. nothing reads them on a route that skips it.
      userId: string;
      authSessionId: string;
    }
  }
}

// a valid signature isn't enough: the sign-in behind the token has to still exist, so
// signing out or changing a password takes effect on the very next request.
export async function authenticate(token: string): Promise<AccessToken> {
  let claims: AccessToken;
  try {
    claims = verifyAccessToken(token);
  } catch {
    throw unauthorized('invalid or expired access token');
  }
  const live = await AuthSession.exists({ _id: claims.sessionId, userId: claims.userId });
  if (!live) throw unauthorized('signed out');
  return claims;
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized('missing access token');
  const claims = await authenticate(header.slice(7));
  req.userId = claims.userId;
  req.authSessionId = claims.sessionId;
  next();
};

// read from the database every time, so taking admin away from someone is immediate.
export const requireAdmin: RequestHandler = async (req, _res, next) => {
  if (!(await User.exists({ _id: req.userId, role: 'admin' }))) throw forbidden();
  next();
};

// the auth routes are the only ones that act on a cookie. SameSite=Strict already keeps
// other sites out; this also stops other origins on the same site.
export const sameOrigin: RequestHandler = (req, _res, next) => {
  const { origin } = req.headers;
  if (origin && origin !== env.WEB_ORIGIN) throw forbidden('cross-origin request refused');
  next();
};
