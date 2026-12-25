import { Router, type CookieOptions, type Response } from 'express';
import { loginSchema, signupSchema } from '@workra/shared';
import { cookieNeedsHttps, env } from '../config/env.js';
import { sameOrigin } from '../middlewares/auth.js';
import {
  loginAccountLimiter,
  loginIpLimiter,
  loginLimiter,
  refreshLimiter,
  signupLimiter,
} from '../middlewares/limits.js';
import * as auth from '../services/auth.service.js';
import { AppError, unauthorized } from '../utils/errors.js';

const COOKIE = 'workra_refresh';

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: cookieNeedsHttps,
  sameSite: 'strict',
  domain: env.COOKIE_DOMAIN,
  // sent to these routes and nowhere else.
  path: '/api/v1/auth',
};

function setCookie(res: Response, refreshToken: string, expires: Date): void {
  res.cookie(COOKIE, refreshToken, { ...cookieOptions, expires });
}

export const authRoutes = Router();

authRoutes.use(sameOrigin);

authRoutes.post('/signup', signupLimiter, async (req, res) => {
  const input = signupSchema.parse(req.body);
  const result = await auth.signup(input, req.get('user-agent'));
  setCookie(res, result.refreshToken, result.refreshExpiresAt);
  res.status(201).json({ user: result.user, accessToken: result.accessToken });
});

authRoutes.post('/login', loginLimiter, loginIpLimiter, loginAccountLimiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const result = await auth.login(input, req.get('user-agent'));
  setCookie(res, result.refreshToken, result.refreshExpiresAt);
  res.json({ user: result.user, accessToken: result.accessToken });
});

authRoutes.post('/refresh', refreshLimiter, async (req, res) => {
  const token: unknown = req.cookies[COOKIE];
  if (typeof token !== 'string') throw unauthorized('not signed in');
  try {
    const { user, accessToken, refreshToken, refreshExpiresAt } = await auth.refresh(token);
    setCookie(res, refreshToken, refreshExpiresAt);
    res.json({ user, accessToken });
  } catch (err) {
    // only when the token was refused. a database hiccup is no reason to sign anyone out.
    if (err instanceof AppError) res.clearCookie(COOKIE, cookieOptions);
    throw err;
  }
});

authRoutes.post('/logout', async (req, res) => {
  const token: unknown = req.cookies[COOKIE];
  await auth.logout(typeof token === 'string' ? token : undefined);
  res.clearCookie(COOKIE, cookieOptions);
  res.status(204).end();
});
