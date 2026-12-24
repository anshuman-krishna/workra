import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { Invite } from '../../src/models/invite.model.js';
import * as roomService from '../../src/services/room.service.js';
import { newRoom, newUser, useDatabase } from '../setup.js';

useDatabase();

const asClient = { role: 'client', expiresInDays: 7 } as const;

describe('invites', () => {
  it('admit one person, with the role that was chosen', async () => {
    const { owner, roomId } = await newRoom();
    const { code } = await roomService.createInvite(owner.id, roomId, asClient);
    const [first, second] = [await newUser(), await newUser()];
    expect((await roomService.joinRoom(first.id, code)).role).toBe('client');
    await expect(roomService.joinRoom(second.id, code)).rejects.toThrow('used');
  });

  it('admit one person even when two click at once', async () => {
    const { owner, roomId } = await newRoom();
    const { code } = await roomService.createInvite(owner.id, roomId, asClient);
    const guests = await Promise.all([newUser(), newUser(), newUser()]);
    const results = await Promise.allSettled(guests.map((g) => roomService.joinRoom(g.id, code)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await roomService.listRoomMembers(owner.id, roomId)).toHaveLength(2);
  });

  it('are not used up by someone already inside', async () => {
    const { owner, roomId } = await newRoom();
    const { code } = await roomService.createInvite(owner.id, roomId, asClient);
    expect((await roomService.joinRoom(owner.id, code)).role).toBe('owner');
    expect((await roomService.joinRoom((await newUser()).id, code)).role).toBe('client');
  });

  it('expire, and can be withdrawn', async () => {
    const { owner, roomId } = await newRoom();
    const guest = await newUser();
    const old = await roomService.createInvite(owner.id, roomId, asClient);
    await Invite.updateOne({ _id: old.id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
    await expect(roomService.joinRoom(guest.id, old.code)).rejects.toThrow('expired');

    const withdrawn = await roomService.createInvite(owner.id, roomId, asClient);
    await roomService.revokeInvite(owner.id, roomId, withdrawn.id);
    await expect(roomService.joinRoom(guest.id, withdrawn.code)).rejects.toThrow('expired');
    expect(await roomService.listInvites(owner.id, roomId)).toEqual([]);
  });

  it('are stored as a hash', async () => {
    const { owner, roomId } = await newRoom();
    const { code } = await roomService.createInvite(owner.id, roomId, asClient);
    expect(JSON.stringify(await Invite.find().lean())).not.toContain(code);
  });

  it('cannot be guessed at speed', async () => {
    const app = createApp();
    const { bearer } = await newUser();
    const guess = () =>
      request(app).post('/api/v1/rooms/join').set('Authorization', bearer).send({ code: 'ABCDEFGHJK' });
    for (let i = 0; i < 10; i += 1) expect((await guess()).status).toBe(404);
    expect((await guess()).status).toBe(429);
  });
});
