import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { PASSWORD, newUser, useDatabase } from '../setup.js';

useDatabase();
const app = createApp();

it('counts requests by person, and by address for everyone else', async () => {
  const [busy, colleague] = [await newUser(), await newUser()];
  const ask = (authorization = '') =>
    request(app).get('/api/v1/health').set('Authorization', authorization);
  for (let n = 0; n < 600; n += 50) {
    await Promise.all(Array.from({ length: 50 }, () => ask(busy.bearer)));
  }
  const refused = await ask(busy.bearer);
  expect(refused.status).toBe(429);
  expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  // the web app is on another origin and has to be able to read that.
  expect(refused.headers['access-control-expose-headers']).toContain('Retry-After');
  expect((await ask(colleague.bearer)).status).toBe(200);
  expect((await ask()).status).toBe(200);
  // a token nobody signed is a stranger like any other.
  expect((await ask(`${busy.bearer}x`)).status).toBe(200);
});

it('caps sign-ins with the right password too', async () => {
  const { user } = await newUser();
  const signIn = () =>
    request(app).post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD });
  for (let n = 0; n < 30; n += 1) expect((await signIn()).status).toBe(200);
  expect((await signIn()).status).toBe(429);
});

it('caps password changes, right or wrong', async () => {
  const { bearer } = await newUser();
  const change = () =>
    request(app)
      .post('/api/v1/users/me/password')
      .set('Authorization', bearer)
      .send({ currentPassword: PASSWORD, newPassword: PASSWORD });
  for (let n = 0; n < 10; n += 1) expect((await change()).status).toBe(204);
  expect((await change()).status).toBe(429);
});
