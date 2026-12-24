import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { AuthSession } from '../../src/models/auth-session.model.js';
import { User } from '../../src/models/user.model.js';
import * as authService from '../../src/services/auth.service.js';
import { PASSWORD, newUser, useDatabase } from '../setup.js';

useDatabase();
const app = createApp();

const cookie = (token: string) => `workra_refresh=${token}`;
const refresh = (token: string) =>
  request(app).post('/api/v1/auth/refresh').set('Cookie', cookie(token));
const me = (token: string) =>
  request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`);

function newCookie(res: request.Response): string {
  const header = String(res.headers['set-cookie']);
  return decodeURIComponent(/workra_refresh=([^;]*)/.exec(header)?.[1] ?? '');
}

const backdateRotation = (ms: number) =>
  AuthSession.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - ms) } });

describe('the refresh cookie', () => {
  it('is scoped to the path the browser really calls', async () => {
    const res = await request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'a', email: 'path@example.com', password: PASSWORD });
    expect(String(res.headers['set-cookie'])).toContain('Path=/api/v1/auth;');
  });

  it('trades an old token for a new one', async () => {
    const user = await newUser();
    const res = await refresh(user.refreshToken);
    expect(res.status).toBe(200);
    expect(newCookie(res)).not.toBe(user.refreshToken);
    expect((await me(res.body.accessToken)).status).toBe(200);
    expect((await refresh(newCookie(res))).status).toBe(200);
  });

  it('never stores the token itself', async () => {
    const user = await newUser();
    const stored = JSON.stringify(await AuthSession.find().lean());
    expect(stored).not.toContain(user.refreshToken.split('.')[2]);
  });

  it('gives tabs that refresh at the same moment the same new token', async () => {
    const user = await newUser();
    const results = await Promise.all([1, 2, 3].map(() => refresh(user.refreshToken)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    const [first, ...others] = results.map(newCookie);
    expect(others).toEqual([first, first]);
    expect((await refresh(first)).status).toBe(200);
  });

  it('answers again when a reload threw the first answer away', async () => {
    const user = await newUser();
    await refresh(user.refreshToken);
    const second = newCookie(await refresh(user.refreshToken));
    await backdateRotation(20 * 60_000);
    expect((await refresh(second)).status).toBe(200);
  });

  it('ends the sign-in when an old token comes back later', async () => {
    const user = await newUser();
    const rotated = newCookie(await refresh(user.refreshToken));
    await backdateRotation(61_000);

    expect((await refresh(user.refreshToken)).status).toBe(401);
    expect((await refresh(rotated)).status).toBe(401);
    expect((await me(user.accessToken)).status).toBe(401);
  });

  it('ends it too when the thief has refreshed several times since', async () => {
    const user = await newUser();
    let stolen = user.refreshToken;
    for (let i = 0; i < 3; i += 1) stolen = newCookie(await refresh(stolen));

    expect((await refresh(user.refreshToken)).status).toBe(401);
    expect((await refresh(stolen)).status).toBe(401);
  });

  it('does not let a made up token end the sign-in it names', async () => {
    const user = await newUser();
    const [id, , mac] = user.refreshToken.split('.');
    for (const forged of [`${id}.0.guess`, `${id}.7.${mac}`, `${id}.0.${mac}x`]) {
      expect((await refresh(forged)).status).toBe(401);
    }
    expect((await refresh(user.refreshToken)).status).toBe(200);
  });

  it('keeps the cookie when it was the database that failed', async () => {
    const user = await newUser();
    vi.spyOn(AuthSession, 'updateOne').mockImplementationOnce(() => {
      throw new Error('connection lost');
    });
    const res = await refresh(user.refreshToken);
    expect(res.status).toBe(500);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await refresh(user.refreshToken)).status).toBe(200);
  });

  it('leaves your other devices alone when that happens', async () => {
    const user = await newUser();
    const phone = await authService.login({ email: user.user.email, password: PASSWORD });
    await refresh(user.refreshToken);
    await AuthSession.updateOne(
      { _id: user.refreshToken.split('.')[0] },
      { $set: { rotatedAt: new Date(Date.now() - 61_000) } },
    );
    await refresh(user.refreshToken);
    expect((await refresh(phone.refreshToken)).status).toBe(200);
  });

  it('refuses expired, malformed and made up tokens', async () => {
    const user = await newUser();
    const [id] = user.refreshToken.split('.');
    for (const bad of [`${id}.guess`, id, 'x', `${id}.a.b`, 'x.y', `${id}.-1.x`, `x.0.${id}`]) {
      expect((await refresh(bad)).status).toBe(401);
    }
    await AuthSession.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await refresh(user.refreshToken)).status).toBe(401);
  });

  it('is only accepted from our own origin', async () => {
    const user = await newUser();
    const res = await refresh(user.refreshToken).set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect((await refresh(user.refreshToken).set('Origin', 'http://localhost:3000')).status).toBe(200);
  });

  it('ignores form posts, so another site cannot sign you in as someone else', async () => {
    const user = await newUser();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .type('form')
      .send({ email: user.user.email, password: PASSWORD });
    expect(res.status).toBe(400);
  });
});

describe('signing out', () => {
  it('kills the access token at once, not in fifteen minutes', async () => {
    const user = await newUser();
    await request(app).post('/api/v1/auth/logout').set('Cookie', cookie(user.refreshToken));
    expect((await me(user.accessToken)).status).toBe(401);
    expect((await refresh(user.refreshToken)).status).toBe(401);
  });

  it('needs a token we signed', async () => {
    const user = await newUser();
    const [id] = user.refreshToken.split('.');
    await request(app).post('/api/v1/auth/logout').set('Cookie', cookie(`${id}.0.guess`));
    expect((await me(user.accessToken)).status).toBe(200);
  });

  it('changing the password signs out everywhere else', async () => {
    const user = await newUser();
    const phone = await authService.login({ email: user.user.email, password: PASSWORD });
    const change = (currentPassword: string) =>
      request(app)
        .post('/api/v1/users/me/password')
        .set('Authorization', user.bearer)
        .send({ currentPassword, newPassword: 'a brand new password' });

    expect((await change('not my password')).status).toBe(400);
    expect((await change(PASSWORD)).status).toBe(204);
    expect((await me(phone.accessToken)).status).toBe(401);
    expect((await me(user.accessToken)).status).toBe(200);
    await expect(
      authService.login({ email: user.user.email, password: PASSWORD }),
    ).rejects.toThrow('invalid email or password');
  });

  it('a password replaced by whoever runs the server signs out everywhere', async () => {
    const user = await newUser();
    const { email } = user.user;
    const password = await authService.replacePassword(email.toUpperCase());

    const signIn = (attempt: string) =>
      request(app).post('/api/v1/auth/login').send({ email, password: attempt });
    expect((await me(user.accessToken)).status).toBe(401);
    expect((await refresh(user.refreshToken)).status).toBe(401);
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await signIn(password)).status).toBe(200);
    await expect(authService.replacePassword('nobody@example.com')).rejects.toThrow('no account');
  });

  it('lists devices and signs the others out', async () => {
    const user = await newUser();
    await authService.login({ email: user.user.email, password: PASSWORD }, 'Phone');
    const list = () =>
      request(app).get('/api/v1/users/me/devices').set('Authorization', user.bearer);
    expect((await list()).body.devices).toHaveLength(2);
    await request(app)
      .post('/api/v1/users/me/devices/sign-out-others')
      .set('Authorization', user.bearer);
    const { devices } = (await list()).body;
    expect(devices).toHaveLength(1);
    expect(devices[0].current).toBe(true);
  });
});

describe('access tokens', () => {
  const secret = process.env.ACCESS_TOKEN_SECRET as string;
  const claims = async () => {
    const user = await newUser();
    return { sub: user.id, sid: user.refreshToken.split('.')[0] };
  };
  const good = { issuer: 'workra', audience: 'workra-api', expiresIn: 60 } as const;

  it('accepts exactly one algorithm', async () => {
    const body = await claims();
    expect((await me(jwt.sign(body, secret, { ...good, algorithm: 'HS256' }))).status).toBe(200);
    expect((await me(jwt.sign(body, secret, { ...good, algorithm: 'HS512' }))).status).toBe(401);
    expect((await me(jwt.sign(body, '', { ...good, algorithm: 'none' }))).status).toBe(401);
  });

  it('checks issuer, audience and the sign-in it names', async () => {
    const body = await claims();
    const other = await newUser();
    expect((await me(jwt.sign(body, secret, { ...good, issuer: 'x' }))).status).toBe(401);
    expect((await me(jwt.sign(body, secret, { ...good, audience: 'x' }))).status).toBe(401);
    const { sid, ...withoutSession } = body;
    expect((await me(jwt.sign(withoutSession, secret, good))).status).toBe(401);
    expect((await me(jwt.sign({ sid, sub: other.id }, secret, good))).status).toBe(401);
  });

  it('does not carry the admin role, so losing it is immediate', async () => {
    const user = await newUser();
    const stats = () => request(app).get('/api/v1/admin/stats').set('Authorization', user.bearer);
    expect((await stats()).status).toBe(403);
    await User.updateOne({ _id: user.id }, { $set: { role: 'admin' } });
    expect((await stats()).status).toBe(200);
    await User.updateOne({ _id: user.id }, { $set: { role: 'user' } });
    expect((await stats()).status).toBe(403);
  });

  it('cannot be used to make yourself an admin', async () => {
    const user = await newUser();
    await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', user.bearer)
      .send({ displayName: 'new name', role: 'admin', passwordHash: 'x' });
    const stored = await User.findById(user.id).select('+passwordHash').lean();
    expect(stored).toMatchObject({ displayName: 'new name', role: 'user' });
    expect(stored?.passwordHash).not.toBe('x');
  });
});

describe('passwords', () => {
  const signup = (password: string) =>
    request(app)
      .post('/api/v1/auth/signup')
      .send({ name: 'p', email: `${password.length}@example.com`, password });

  it('refuses what bcrypt would silently cut short', async () => {
    expect((await signup('a'.repeat(72))).status).toBe(201);
    expect((await signup('a'.repeat(73))).status).toBe(400);
    expect((await signup('é'.repeat(37))).status).toBe(400);
    expect((await signup('ninechars')).status).toBe(400);
  });

  it('does not treat an object as a query', async () => {
    await newUser();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
  });

  it('answers the same for a wrong password and an unknown address', async () => {
    const user = await newUser();
    const attempt = (email: string) =>
      request(app).post('/api/v1/auth/login').send({ email, password: 'wrong password' });
    const [known, unknown] = [await attempt(user.user.email), await attempt('nobody@example.com')];
    expect(known.status).toBe(401);
    expect(unknown.body).toEqual(known.body);
  });

  it('stops guessing at one account, whatever case the address is typed in', async () => {
    const user = await newUser();
    const { email } = user.user;
    const attempt = (address: string, password: string) =>
      request(app).post('/api/v1/auth/login').send({ email: address, password });
    for (let i = 0; i < 10; i += 1) {
      await attempt(i % 2 ? email : email.toUpperCase(), 'wrong password');
    }
    expect((await attempt(email, PASSWORD)).status).toBe(429);
  });
});
