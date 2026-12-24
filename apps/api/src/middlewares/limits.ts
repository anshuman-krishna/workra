import type { NextFunction, Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { verifyAccessToken } from '../utils/jwt.js';
import { logger } from '../utils/logger.js';

const MINUTE = 60_000;

const byIp = (req: Request) => ipKeyGenerator(req.ip ?? '');
const byUser = (req: Request) => req.userId;

// whoever is signed in has a budget of their own, or a busy office would run out of one.
// the signature is enough to tell who it is. whether they may come in is checked later.
function byPerson(req: Request): string {
  try {
    return verifyAccessToken(req.headers.authorization?.slice('Bearer '.length) ?? '').userId;
  } catch {
    return byIp(req);
  }
}

interface Limit {
  name: string;
  windowMs: number;
  limit: number;
  key: (req: Request) => string;
  message?: string;
  failuresOnly?: boolean;
}

// generic over the route's params, so handlers after it keep their inferred `req.params`.
type AnyRoute = <P>(req: Request<P>, res: Response, next: NextFunction) => void;

function limiter({ name, windowMs, limit, key, message, failuresOnly = false }: Limit): AnyRoute {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator: key,
    skipSuccessfulRequests: failuresOnly,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res, _next, options) => {
      logger.warn({ limiter: name }, 'rate limit hit');
      res.status(options.statusCode).json({
        error: { code: 'rate_limited', message: message ?? 'too many requests, slow down' },
      });
    },
  }) as unknown as AnyRoute;
}

const tooManyTries = 'too many attempts. wait fifteen minutes and try again.';

export const globalLimiter = limiter({
  name: 'global',
  windowMs: MINUTE,
  limit: 600,
  key: byPerson,
});

export const signupLimiter = limiter({
  name: 'signup',
  windowMs: 60 * MINUTE,
  limit: 20,
  key: byIp,
});

// however it ends: checking the right password is as much work as checking a wrong one.
export const loginLimiter = limiter({ name: 'login', windowMs: MINUTE, limit: 30, key: byIp });

// two nets for password guessing: one address trying many accounts, and many addresses
// trying one account. only failures count.
export const loginIpLimiter = limiter({
  name: 'login-ip',
  windowMs: 15 * MINUTE,
  limit: 30,
  key: byIp,
  message: tooManyTries,
  failuresOnly: true,
});
export const loginAccountLimiter = limiter({
  name: 'login-account',
  windowMs: 15 * MINUTE,
  limit: 10,
  key: (req) => String(req.body?.email ?? '').trim().toLowerCase().slice(0, 254),
  message: tooManyTries,
  failuresOnly: true,
});

export const passwordLimiter = limiter({
  name: 'password',
  windowMs: 15 * MINUTE,
  limit: 10,
  key: byUser,
  message: tooManyTries,
});

// every page load refreshes once, and a whole office can share an address. so only refused
// tokens count, the rest is left to the global limit.
export const refreshLimiter = limiter({
  name: 'refresh',
  windowMs: MINUTE,
  limit: 30,
  key: byIp,
  failuresOnly: true,
});

// 31^10 codes, 10 wrong guesses per quarter hour.
export const inviteLimiter = limiter({
  name: 'invite',
  windowMs: 15 * MINUTE,
  limit: 10,
  key: byUser,
  message: tooManyTries,
  failuresOnly: true,
});

export const writeLimiter = limiter({ name: 'write', windowMs: MINUTE, limit: 90, key: byUser });
export const uploadLimiter = limiter({ name: 'upload', windowMs: MINUTE, limit: 20, key: byUser });
export const exportLimiter = limiter({ name: 'export', windowMs: MINUTE, limit: 20, key: byUser });
export const draftLimiter = limiter({ name: 'draft', windowMs: MINUTE, limit: 6, key: byUser });
export const sharedLimiter = limiter({ name: 'shared', windowMs: MINUTE, limit: 60, key: byIp });
