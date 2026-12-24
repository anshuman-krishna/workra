import { readdirSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { FileModel } from '../../src/models/file.model.js';
import { signFileLink } from '../../src/utils/tokens.js';
import { addMember, newRoom, newUser, useDatabase } from '../setup.js';

useDatabase();
const app = createApp();

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]);

const upload = (bearer: string, roomId: string, body: Buffer, filename: string, contentType = 'text/plain') =>
  request(app)
    .post(`/api/v1/rooms/${roomId}/files`)
    .set('Authorization', bearer)
    .attach('file', body, { filename, contentType });

async function linkFor(bearer: string, fileId: string): Promise<string> {
  const res = await request(app).get(`/api/v1/files/${fileId}`).set('Authorization', bearer);
  return res.body.file.downloadUrl;
}

describe('uploads', () => {
  it('records what the bytes are, not what the browser said', async () => {
    const { owner, roomId } = await newRoom();
    const png = await upload(owner.bearer, roomId, PNG, 'logo.txt', 'text/html');
    expect(png.body.file.mimeType).toBe('image/png');
    const html = await upload(owner.bearer, roomId, Buffer.from('<script>1</script>'), 'a.html', 'text/html');
    expect(html.body.file.mimeType).toBe('text/plain');
  });

  it('refuses programs, renamed or not', async () => {
    const { owner, roomId } = await newRoom();
    for (const [body, name] of [
      [EXE, 'setup.exe'],
      [EXE, 'invoice.pdf'],
      [Buffer.from('echo'), 'run.bat'],
      [Buffer.from('echo'), 'run.bat.'],
      [Buffer.from('echo'), 'run.BAT '],
    ] as const) {
      expect([name, (await upload(owner.bearer, roomId, body, name)).status]).toEqual([name, 400]);
    }
  });

  it('keeps names harmless and readable', async () => {
    const { owner, roomId } = await newRoom();
    const nameOf = async (name: string) =>
      (await upload(owner.bearer, roomId, Buffer.from('x'), name)).body.file.name;
    expect(await nameOf('../../etc/passwd')).toBe('passwd');
    expect(await nameOf('請求書.txt')).toBe('請求書.txt');
    expect(await nameOf('photo\u202egpj.txt')).toBe('photogpj.txt');
  });

  it('turns outsiders away before reading the file', async () => {
    const { roomId } = await newRoom();
    const { bearer } = await newUser();
    expect((await upload(bearer, roomId, PNG, 'a.png')).status).toBe(403);
    expect(await FileModel.countDocuments()).toBe(0);
  });

  it('answers oversized files and odd forms with a 4xx', async () => {
    const { owner, roomId } = await newRoom();
    const big = Buffer.alloc(env.STORAGE_MAX_UPLOAD_BYTES + 1);
    expect((await upload(owner.bearer, roomId, big, 'big.bin')).status).toBe(413);
    const wrongField = await request(app)
      .post(`/api/v1/rooms/${roomId}/files`)
      .set('Authorization', owner.bearer)
      .attach('other', PNG, 'a.png');
    expect(wrongField.status).toBe(400);
    const nothing = await request(app)
      .post(`/api/v1/rooms/${roomId}/files`)
      .set('Authorization', owner.bearer);
    expect(nothing.status).toBe(400);
  });

  it('stops at the room quota, and leaves nothing behind', async () => {
    const { owner, roomId } = await newRoom();
    await upload(owner.bearer, roomId, PNG, 'a.png');
    await FileModel.updateMany({}, { $set: { size: env.STORAGE_ROOM_QUOTA_BYTES } });
    expect((await upload(owner.bearer, roomId, PNG, 'b.png')).status).toBe(413);
    expect(readdirSync(`${env.STORAGE_LOCAL_DIR}/rooms/${roomId}`)).toHaveLength(1);
  });

  it('only lets the owner delete what others uploaded', async () => {
    const { owner, roomId } = await newRoom();
    const [a, b] = [await addMember(owner.id, roomId), await addMember(owner.id, roomId)];
    const { id } = (await upload(a.bearer, roomId, PNG, 'mine.png')).body.file;
    const remove = (bearer: string) =>
      request(app).delete(`/api/v1/files/${id}`).set('Authorization', bearer);
    expect((await remove(b.bearer)).status).toBe(403);
    expect((await remove(a.bearer)).status).toBe(204);
  });
});

describe('download links', () => {
  it('serve the bytes as an inert attachment, without a session', async () => {
    const { owner, roomId } = await newRoom();
    const { id } = (await upload(owner.bearer, roomId, PNG, '請求書 "v2".png')).body.file;
    const res = await request(app).get(await linkFor(owner.bearer, id));
    expect(res.status).toBe(200);
    expect(Buffer.compare(res.body, PNG)).toBe(0);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="/);
    expect(res.headers['content-disposition']).toContain("filename*=UTF-8''%E8%AB%8B");
  });

  it('cannot be altered or outlived', async () => {
    const { owner, roomId } = await newRoom();
    const { id } = (await upload(owner.bearer, roomId, PNG, 'a.png')).body.file;
    const link = await linkFor(owner.bearer, id);
    expect((await request(app).get(link.replace('.png?', '.txt?'))).status).toBe(404);
    expect((await request(app).get(link.replace('name=a.png', 'name=b.exe'))).status).toBe(404);
    expect((await request(app).get(link.replace(/exp=\d+/, 'exp=9999999999'))).status).toBe(404);
    expect((await request(app).get(link.split('?')[0])).status).toBe(404);

    const { storageKey } = (await FileModel.findById(id).lean()) ?? { storageKey: '' };
    const past = Math.floor(Date.now() / 1000) - 1;
    const stale = `/api/v1/files/local/${encodeURIComponent(storageKey)}?name=a&exp=${past}&sig=${signFileLink(storageKey, 'a', past)}`;
    expect((await request(app).get(stale)).status).toBe(404);
  });

  it('cannot leave the upload folder even with a valid signature', async () => {
    const key = '../../../../../../../../etc/hosts';
    const exp = Math.floor(Date.now() / 1000) + 60;
    const url = `/api/v1/files/local/${encodeURIComponent(key)}?name=x&exp=${exp}&sig=${signFileLink(key, 'x', exp)}`;
    expect((await request(app).get(url)).status).toBe(404);
  });
});
