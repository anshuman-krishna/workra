import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { addMember, useDatabase } from '../setup.js';
import { env } from '../../src/config/env.js';
import { FileModel } from '../../src/models/file.model.js';
import { localRoot } from '../../src/storage/local.adapter.js';
import * as authService from '../../src/services/auth.service.js';
import * as roomService from '../../src/services/room.service.js';
import * as fileService from '../../src/services/file.service.js';

useDatabase();
afterEach(() => vi.restoreAllMocks());

async function newUserAndRoom() {
  const auth = await authService.signup({
    name: 'file tester',
    email: 'file@example.com',
    password: 'password123456',
  });
  const room = await roomService.createRoom(auth.user.id, 'file room');
  return { userId: auth.user.id, roomId: room.id };
}

describe('file service', () => {
  it('uploads a file and returns it in the list', async () => {
    const { userId, roomId } = await newUserAndRoom();

    const uploaded = await fileService.uploadFile(userId, roomId, {
      name: 'notes.txt',
      buffer: Buffer.from('hello world'),
    });

    expect(uploaded.name).toBe('notes.txt');
    expect(uploaded.version).toBe(1);
    expect(uploaded.size).toBe(11);

    const listed = await fileService.listFiles(userId, roomId);
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe(uploaded.id);
  });

  it('creates a new version when uploading with the same name', async () => {
    const { userId, roomId } = await newUserAndRoom();

    const v1 = await fileService.uploadFile(userId, roomId, {
      name: 'doc.md',
      buffer: Buffer.from('# v1'),
    });

    const v2 = await fileService.uploadFile(userId, roomId, {
      name: 'doc.md',
      buffer: Buffer.from('# v2 with more content'),
    });

    expect(v2.version).toBe(2);

    const listed = await fileService.listFiles(userId, roomId);
    expect(listed.map((f) => f.id)).toEqual([v2.id]);

    // either version leads to the whole history.
    for (const { id } of [v1, v2]) {
      const versions = await fileService.listFileVersions(userId, id);
      expect(versions.map((v) => [v.id, v.version])).toEqual([
        [v2.id, 2],
        [v1.id, 1],
      ]);
    }
  });

  describe('uploads of one name that arrive together', () => {
    // sizes tell the uploads apart, so a lost one would show.
    const uploadMany = (userId: string, roomId: string, name: string) =>
      Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          fileService.uploadFile(userId, roomId, { name, buffer: Buffer.alloc(i + 1, 'x') }),
        ),
      );
    const numbers = (files: Array<{ version: number }>) => files.map((f) => f.version).sort();

    async function expectOneHistory(userId: string, roomId: string, count: number) {
      const listed = await fileService.listFiles(userId, roomId);
      expect(listed.map((f) => [f.name, f.version])).toEqual([['plan.pdf', count]]);
      const versions = await fileService.listFileVersions(userId, listed[0].id);
      expect(versions.map((v) => v.version)).toEqual(
        Array.from({ length: count }, (_, i) => count - i),
      );
      const rows = await FileModel.find({ roomId }).lean();
      expect(rows).toHaveLength(count);
      expect(rows.every((r) => existsSync(path.join(localRoot, r.storageKey)))).toBe(true);
      return versions;
    }

    it('become versions 1 to 8 when the name is new', async () => {
      const { userId, roomId } = await newUserAndRoom();
      const made = await uploadMany(userId, roomId, 'plan.pdf');
      expect(numbers(made)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      const versions = await expectOneHistory(userId, roomId, 8);
      expect(versions.map((v) => v.size).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    it('carry on from the last version when it is not', async () => {
      const { userId, roomId } = await newUserAndRoom();
      const first = await fileService.uploadFile(userId, roomId, {
        name: 'plan.pdf',
        buffer: Buffer.alloc(100, 'x'),
      });
      const made = await uploadMany(userId, roomId, 'plan.pdf');
      expect(numbers(made)).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
      const versions = await expectOneHistory(userId, roomId, 9);
      expect(versions.at(-1)?.id).toBe(first.id);
    });

    it('cannot squeeze past the room quota side by side', async () => {
      const { userId, roomId } = await newUserAndRoom();
      await fileService.uploadFile(userId, roomId, { name: 'big.bin', buffer: Buffer.from('x') });
      await FileModel.updateMany({}, { $set: { size: env.STORAGE_ROOM_QUOTA_BYTES - 100 } });
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, i) =>
          fileService.uploadFile(userId, roomId, { name: `${i}.txt`, buffer: Buffer.alloc(60, 'x') }),
        ),
      );
      const refused = results.filter((r) => r.status === 'rejected');
      expect(refused.length).toBeGreaterThanOrEqual(5);
      expect(refused.every((r) => r.reason.code === 'quota_exceeded')).toBe(true);
      const kept = 1 + results.length - refused.length;
      expect(await FileModel.countDocuments({ roomId })).toBe(kept);
      expect(readdirSync(path.join(localRoot, 'rooms', roomId))).toHaveLength(kept);
    });
  });

  it('leaves a version alone that arrives while the file is being deleted', async () => {
    const { userId, roomId } = await newUserAndRoom();
    const colleague = await addMember(userId, roomId);
    const old = await fileService.uploadFile(colleague.id, roomId, {
      name: 'plan.pdf',
      buffer: Buffer.from('v1'),
    });
    const deleteMany = FileModel.deleteMany.bind(FileModel);
    vi.spyOn(FileModel, 'deleteMany').mockImplementationOnce(((filter: object) =>
      fileService
        .uploadFile(userId, roomId, { name: 'plan.pdf', buffer: Buffer.from('v2') })
        .then(() => deleteMany(filter))) as unknown as typeof FileModel.deleteMany);

    // a collaborator may only delete a file whose versions are all theirs, and v2 is not.
    await fileService.deleteFile(colleague.id, old.id);
    const listed = await fileService.listFiles(userId, roomId);
    expect(listed.map((f) => [f.name, f.version, f.uploadedBy.id])).toEqual([
      ['plan.pdf', 2, userId],
    ]);
  });

  it('rejects empty uploads', async () => {
    const { userId, roomId } = await newUserAndRoom();

    await expect(
      fileService.uploadFile(userId, roomId, {
        name: 'empty.txt',
        buffer: Buffer.alloc(0),
      }),
    ).rejects.toThrow('file is empty');
  });

  it('rejects non-members', async () => {
    const { roomId } = await newUserAndRoom();
    const intruder = await authService.signup({
      name: 'outsider',
      email: 'out@example.com',
      password: 'password123456',
    });

    await expect(
      fileService.uploadFile(intruder.user.id, roomId, {
        name: 'hack.txt',
        buffer: Buffer.from('nope'),
      }),
    ).rejects.toThrow('not a member');
  });

  it('returns a signed url for download', async () => {
    const { userId, roomId } = await newUserAndRoom();
    const uploaded = await fileService.uploadFile(userId, roomId, {
      name: 'signed.txt',
      buffer: Buffer.from('signed data'),
    });

    const withUrl = await fileService.getFileWithUrl(userId, uploaded.id);
    expect(withUrl.downloadUrl).toBeTruthy();
    expect(new Date(withUrl.expiresAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('deletes every version in the stack', async () => {
    const { userId, roomId } = await newUserAndRoom();
    await fileService.uploadFile(userId, roomId, {
      name: 'bye.txt',
      buffer: Buffer.from('v1'),
    });
    const v2 = await fileService.uploadFile(userId, roomId, {
      name: 'bye.txt',
      buffer: Buffer.from('v2'),
    });

    await fileService.deleteFile(userId, v2.id);

    const remaining = await fileService.listFiles(userId, roomId);
    expect(remaining).toHaveLength(0);
  });
});
