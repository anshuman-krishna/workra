import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import type { RoomRole } from '@workra/shared';
import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import * as authService from '../src/services/auth.service.js';
import * as roomService from '../src/services/room.service.js';

// a real mongod per file, reached the way the server reaches it: migrations, then indexes.
export function useDatabase(): void {
  let mongod: MongoMemoryServer;
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
  });
  afterAll(async () => {
    await disconnectDatabase();
    await mongod.stop();
  });
  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  });
}

export const PASSWORD = 'correct horse battery';

let people = 0;

export async function newUser(name = 'someone') {
  people += 1;
  const result = await authService.signup({
    name,
    email: `person${people}@example.com`,
    password: PASSWORD,
  });
  return { ...result, id: result.user.id, bearer: `Bearer ${result.accessToken}` };
}

export async function newRoom(name = 'a room') {
  const owner = await newUser('the owner');
  const room = await roomService.createRoom(owner.id, name);
  return { owner, roomId: room.id };
}

export async function addMember(
  ownerId: string,
  roomId: string,
  role: Exclude<RoomRole, 'owner'> = 'collaborator',
) {
  const member = await newUser(`a ${role}`);
  const { code } = await roomService.createInvite(ownerId, roomId, { role, expiresInDays: 7 });
  await roomService.joinRoom(member.id, code);
  return member;
}
