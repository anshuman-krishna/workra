import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { newRoom, newUser, useDatabase } from '../setup.js';

useDatabase();
const app = createApp();

describe('the api as a whole', () => {
  it('says it is up and nothing more', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('answers bad json and oversized bodies with a 4xx', async () => {
    const post = (body: string) =>
      request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send(body);
    expect((await post('{"email":')).status).toBe(400);
    expect((await post(JSON.stringify({ email: 'x'.repeat(200_000) }))).status).toBe(413);
  });

  it('answers an undecodable url with a 4xx', async () => {
    const { bearer } = await newUser();
    const res = await request(app).get('/api/v1/rooms/%E0%A4%A').set('Authorization', bearer);
    expect(res.status).toBe(400);
  });

  it('only lets the web origin read responses', async () => {
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });

  it('sends hardened headers and keeps responses out of caches', async () => {
    const { bearer } = await newUser();
    const { headers } = await request(app).get('/api/v1/rooms').set('Authorization', bearer);
    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['cache-control']).toBe('no-store');
  });

  it('does not believe a made up forwarded address', async () => {
    const attempt = (n: number) =>
      request(app)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', `10.0.0.${n}`)
        .send({ email: `nobody${n}@example.com`, password: 'wrong password' });
    const statuses = [];
    for (let n = 0; n < 31; n += 1) statuses.push((await attempt(n)).status);
    expect(statuses.at(0)).toBe(401);
    expect(statuses.at(-1)).toBe(429);
  });

  it('counts refused refreshes, not people reloading a page', async () => {
    const refresh = (token: string) =>
      request(app).post('/api/v1/auth/refresh').set('Cookie', `workra_refresh=${token}`);
    let { refreshToken: token } = await newUser();
    for (let n = 0; n < 40; n += 1) {
      const res = await refresh(token);
      expect(res.status).toBe(200);
      token = /workra_refresh=([^;]+)/.exec(res.headers['set-cookie'][0])![1];
    }
    const forged = [];
    for (let n = 0; n < 31; n += 1) forged.push((await refresh(`${token}x`)).status);
    expect(forged.at(0)).toBe(401);
    expect(forged.at(-1)).toBe(429);
  });

  it('takes operators in a query string as text, or not at all', async () => {
    const { owner, roomId } = await newRoom();
    const get = (query: string) =>
      request(app).get(`/api/v1/rooms/${roomId}/sessions?${query}`).set('Authorization', owner.bearer);
    expect((await get('userId[$ne]=x')).status).toBeLessThan(500);
    expect((await get('userId=x')).status).toBe(400);
    expect((await get('from[$gt]=1')).status).toBeLessThan(500);
    expect((await get('limit=100000')).status).toBe(400);
  });
});
