import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/db/connect.js';
import { Room } from '../../src/models/room.model.js';
import * as authService from '../../src/services/auth.service.js';
import * as roomService from '../../src/services/room.service.js';
import { hashPassword } from '../../src/utils/password.js';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
});
afterAll(async () => {
  await disconnectDatabase();
  await mongod.stop();
});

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
});
