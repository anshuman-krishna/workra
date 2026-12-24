import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/db/connect.js';
import { runMigrations } from '../../src/db/migrations.js';
import { Room } from '../../src/models/room.model.js';
import * as authService from '../../src/services/auth.service.js';
import * as fileService from '../../src/services/file.service.js';
import * as roomService from '../../src/services/room.service.js';
import { hashPassword } from '../../src/utils/password.js';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
});
afterEach(disconnectDatabase);
afterAll(() => mongod.stop());

describe('a database left behind by version one', () => {
  it('opens, keeps its data and loses what should not be there', async () => {
    const { connection } = await mongoose.connect(mongod.getUri(), { autoIndex: false });
    const db = connection.db;
    if (!db) throw new Error('no connection');
    const userId = new mongoose.Types.ObjectId();
    const roomId = new mongoose.Types.ObjectId();
    const now = new Date();
    await db.collection('users').insertOne({
      _id: userId,
      name: 'Old Timer',
      displayName: 'old timer',
      avatarSeed: 'abcd1234',
      email: 'old@example.com',
      passwordHash: await hashPassword('password123'),
      role: 'user',
      refreshTokens: [{ jti: 'x', tokenHash: 'y', expiresAt: now }],
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('rooms').insertOne({
      _id: roomId,
      name: 'old room',
      ownerId: userId,
      inviteCode: 'ABC234',
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('rooms').createIndex({ inviteCode: 1 }, { unique: true });
    await db.collection('memberships').insertOne({ userId, roomId, role: 'owner', joinedAt: now });
    await db.collection('activitylogs').insertOne({
      userId,
      roomId,
      type: 'message_sent',
      metadata: { preview: 'something private', hasAttachments: false },
      createdAt: now,
    });
    await mongoose.disconnect();

    // twice, since every boot runs this.
    await connectDatabase(mongod.getUri());
    await disconnectDatabase();
    await connectDatabase(mongod.getUri());

    const raw = mongoose.connection.db;
    const everything = JSON.stringify([
      await raw?.collection('users').find().toArray(),
      await raw?.collection('rooms').find().toArray(),
      await raw?.collection('activitylogs').find().toArray(),
    ]);
    for (const gone of ['refreshTokens', 'ABC234', 'something private']) {
      expect(everything).not.toContain(gone);
    }

    // the short password predates the ten character rule and still has to work.
    const { user } = await authService.login({ email: 'old@example.com', password: 'password123' });
    const [room] = await roomService.listUserRooms(user.id);
    expect(room).toMatchObject({ name: 'old room', role: 'owner', archived: false });
    expect(room.billing).toMatchObject({ hourlyRate: null, currency: 'EUR' });

    // two rooms without a code would have collided on the old unique index.
    await roomService.createRoom(user.id, 'second');
    await roomService.createRoom(user.id, 'third');
    expect(await Room.countDocuments()).toBe(3);
  });

  // what its upload code left behind when two uploads of one name crossed.
  it('gets one history per file name back, with every row and number accounted for', async () => {
    const uri = mongod.getUri('forked');
    await mongoose.connect(uri, { autoIndex: false });
    const raw = () => mongoose.connection.collection('files');
    const id = () => new mongoose.Types.ObjectId();
    const [userId, roomId, otherRoomId] = [id(), id(), id()];
    const row = (
      name: string,
      day: number,
      version: number,
      isLatest: boolean,
      rootFileId?: mongoose.Types.ObjectId,
      room = roomId,
    ) => {
      const _id = id();
      const at = new Date(Date.UTC(2026, 0, day));
      return {
        _id,
        roomId: room,
        rootFileId: rootFileId ?? _id,
        name,
        mimeType: 'application/pdf',
        size: day,
        storageKey: `rooms/${String(room)}/${String(_id)}.pdf`,
        version,
        isLatest,
        uploadedBy: userId,
        createdAt: at,
        updatedAt: at,
      };
    };

    // a new name, sent twice at once: two histories. one of them went on to a version 2.
    const plan1 = row('plan.pdf', 1, 1, false);
    const plan2 = row('plan.pdf', 2, 1, true);
    const plan3 = row('plan.pdf', 3, 2, true, plan1._id);
    // a known name, sent twice at once: one history with two second versions.
    const logo1 = row('logo.pdf', 4, 1, false);
    const logo2 = row('logo.pdf', 5, 2, true, logo1._id);
    const logo3 = row('logo.pdf', 6, 2, true, logo1._id);
    // an upload that failed halfway: nothing is latest, so the room stopped listing it.
    const hidden = row('hidden.pdf', 7, 1, false);
    // names went through latin-1 on their way in.
    const mangled = Buffer.from('orçamento.pdf').toString('latin1');
    const budget1 = row(mangled, 7, 1, false);
    const budget2 = row(mangled, 8, 2, true, budget1._id);
    // nothing wrong with these.
    const accent = row('março.pdf', 7, 1, true);
    const brief1 = row('brief.pdf', 8, 1, false);
    const brief2 = row('brief.pdf', 9, 2, true, brief1._id);
    const elsewhere = row('plan.pdf', 10, 1, true, undefined, otherRoomId);

    const before = [
      plan3, plan2, plan1, logo3, logo2, logo1, hidden, budget2, budget1, accent, brief2, brief1,
      elsewhere,
    ];
    await raw().insertMany(before);
    const log = () => mongoose.connection.collection('activitylogs');
    await log().insertMany([
      { type: 'file_uploaded', userId, roomId, metadata: { name: mangled }, createdAt: new Date() },
      { type: 'room_created', userId, roomId, metadata: { name: 'Verão' }, createdAt: new Date() },
    ]);
    await raw().createIndex({ roomId: 1, name: 1, isLatest: 1 });
    await mongoose.connection.collection('memberships').insertMany([
      { userId, roomId, role: 'owner', joinedAt: new Date() },
      { userId, roomId: otherRoomId, role: 'owner', joinedAt: new Date() },
    ]);

    // two servers that boot together.
    await Promise.all([runMigrations(), runMigrations()]);
    await mongoose.disconnect();
    await connectDatabase(uri);

    const numbers = new Map<unknown, number>([
      [plan1, 1], [plan2, 2], [plan3, 3],
      [logo1, 1], [logo2, 2], [logo3, 3],
      [hidden, 1],
      [budget1, 1], [budget2, 2],
      [accent, 1],
      [brief1, 1], [brief2, 2],
      [elsewhere, 1],
    ]);
    const expected = before.map((file) => {
      const { isLatest: _flag, rootFileId: _root, ...kept } = file;
      const name = file.name === mangled ? 'orçamento.pdf' : file.name;
      return { ...kept, name, version: numbers.get(file) };
    });
    const byId = (a: { _id: unknown }, b: { _id: unknown }) =>
      String(a._id).localeCompare(String(b._id));
    const after = await raw().find().toArray();
    expect(after.sort(byId)).toEqual(expected.sort(byId));

    const named = (await log().find().sort({ type: 1 }).toArray()).map((a) => a.metadata.name);
    expect(named).toEqual(['orçamento.pdf', 'Verão']);

    const user = String(userId);
    const listed = await fileService.listFiles(user, String(roomId));
    expect(listed.map((f) => [f.name, f.version, f.id])).toEqual([
      ['brief.pdf', 2, String(brief2._id)],
      ['orçamento.pdf', 2, String(budget2._id)],
      ['hidden.pdf', 1, String(hidden._id)],
      ['março.pdf', 1, String(accent._id)],
      ['logo.pdf', 3, String(logo3._id)],
      ['plan.pdf', 3, String(plan3._id)],
    ]);
    const history = await fileService.listFileVersions(user, String(plan2._id));
    expect(history.map((f) => f.id)).toEqual([plan3, plan2, plan1].map((f) => String(f._id)));

    // even a server that never heard of the migration can't start another history now.
    await expect(raw().insertOne(row('plan.pdf', 11, 1, true))).rejects.toMatchObject({
      code: 11000,
    });
    for (const [name, version] of [['plan.pdf', 4], ['orçamento.pdf', 3]] as const) {
      const next = await fileService.uploadFile(user, String(roomId), {
        name,
        buffer: Buffer.from('the next one'),
      });
      expect(next.version).toBe(version);
    }

    // and once more from the top, as if nobody had noted that it ran.
    const settled = await raw().find().sort({ _id: 1 }).toArray();
    await mongoose.connection.collection('migrations').deleteMany({});
    await runMigrations();
    expect(await raw().find().sort({ _id: 1 }).toArray()).toEqual(settled);
  });
});
