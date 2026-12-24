import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { RoomRole } from '@workra/shared';
import { createApp } from '../../src/app.js';
import { itemRoutes } from '../../src/routes/item.routes.js';
import { roomRoutes } from '../../src/routes/room.routes.js';
import { sessionRoutes } from '../../src/routes/session.routes.js';
import * as activityLog from '../../src/services/activity-log.service.js';
import * as eventService from '../../src/services/event.service.js';
import * as fileService from '../../src/services/file.service.js';
import * as messageService from '../../src/services/message.service.js';
import * as roomService from '../../src/services/room.service.js';
import * as sessionService from '../../src/services/session.service.js';
import * as shareService from '../../src/services/share.service.js';
import * as taskService from '../../src/services/task.service.js';
import { addMember, newRoom, newUser, useDatabase } from '../setup.js';

useDatabase();
const app = createApp();

type Method = 'get' | 'post' | 'patch' | 'delete';
type Who = RoomRole | 'outsider' | 'removed';

const range = 'from=2026-04-01&to=2026-04-30';
const body = { from: '2026-04-01', to: '2026-04-30' };
const entry = {
  intent: 'sneaking in',
  startTime: '2026-04-02T09:00:00Z',
  endTime: '2026-04-02T10:00:00Z',
};
const all: RoomRole[] = ['owner', 'collaborator', 'client'];
const team: RoomRole[] = ['owner', 'collaborator'];
const owner: RoomRole[] = ['owner'];

// every route that touches a room, and who may use it. ids in braces are filled in with
// things that belong to the owner.
const routes: Array<[Method, string, RoomRole[], object?]> = [
  ['get', '/rooms/{room}', all],
  ['patch', '/rooms/{room}', owner, { name: 'renamed' }],
  ['get', '/rooms/{room}/members', all],
  ['patch', '/rooms/{room}/members/{member}', owner, { role: 'client' }],
  ['delete', '/rooms/{room}/members/{member}', owner],
  ['get', '/rooms/{room}/invites', owner],
  ['post', '/rooms/{room}/invites', owner, {}],
  ['delete', '/rooms/{room}/invites/{invite}', owner],
  ['get', '/rooms/{room}/sessions', all],
  ['get', '/rooms/{room}/hours', all],
  ['get', '/rooms/{room}/tasks', all],
  ['post', '/rooms/{room}/tasks', team, { title: 'a task' }],
  ['get', '/rooms/{room}/files', all],
  ['get', '/rooms/{room}/activity', all],
  ['get', '/rooms/{room}/messages', all],
  ['post', '/rooms/{room}/messages', all, { content: 'hello' }],
  ['get', '/rooms/{room}/events', all],
  ['post', '/rooms/{room}/events', team, { title: 'call', type: 'meeting', date: '2026-04-03' }],
  ['get', `/rooms/{room}/calendar?${range}`, all],
  ['get', `/rooms/{room}/report?${range}`, all],
  ['get', `/rooms/{room}/report.csv?${range}`, all],
  ['post', '/rooms/{room}/report/pdf', all, body],
  ['get', '/rooms/{room}/shares', owner],
  ['post', '/rooms/{room}/shares', owner, body],
  ['delete', '/rooms/{room}/shares/{share}', owner],
  ['post', '/sessions/start', team, { roomId: '{room}', intent: 'work' }],
  ['post', '/sessions', team, { roomId: '{room}', ...entry }],
  ['patch', '/sessions/{session}', owner, { intent: 'changed' }],
  ['get', '/sessions/{session}/changes', all],
  ['delete', '/sessions/{session}', owner],
  ['get', '/tasks/{task}', all],
  ['get', '/tasks/{task}/sessions', all],
  ['patch', '/tasks/{task}', team, { title: 'changed' }],
  ['delete', '/tasks/{task}', team],
  ['get', '/files/{file}', all],
  ['get', '/files/{file}/versions', all],
  ['delete', '/files/{file}', owner],
  ['delete', '/messages/{message}', owner],
  ['delete', '/events/{event}', owner],
];

async function roomWithEverything() {
  const { owner: boss, roomId } = await newRoom();
  const bystander = await addMember(boss.id, roomId);
  const [task, file, message, event, session, invite, share] = await Promise.all([
    taskService.createTask(boss.id, roomId, { title: 'theirs' }),
    fileService.uploadFile(boss.id, roomId, { name: 'theirs.txt', buffer: Buffer.from('x') }),
    messageService.sendMessage(boss.id, roomId, { content: 'theirs' }),
    eventService.createEvent(boss.id, roomId, {
      title: 'theirs',
      type: 'deadline',
      date: '2026-04-20',
    }),
    sessionService.createEntry(boss.id, {
      roomId,
      intent: 'theirs',
      startTime: '2026-04-01T09:00:00Z',
      endTime: '2026-04-01T10:00:00Z',
    }),
    roomService.createInvite(boss.id, roomId, { role: 'client', expiresInDays: 7 }),
    shareService.createShare(boss.id, roomId, body),
  ]);
  const ids: Record<string, string> = {
    room: roomId,
    member: bystander.id,
    task: task.id,
    file: file.id,
    message: message.id,
    event: event.id,
    session: session.id,
    invite: invite.id,
    share: share.id,
  };
  return { boss, roomId, fill: (text: string) => text.replace(/\{(\w+)\}/g, (_, k) => ids[k]) };
}

async function become(who: Who, boss: { id: string; bearer: string }, roomId: string) {
  if (who === 'owner') return boss;
  if (who === 'outsider') return newUser();
  if (who !== 'removed') return addMember(boss.id, roomId, who);
  const member = await addMember(boss.id, roomId);
  await roomService.removeMember(boss.id, roomId, member.id);
  return member;
}

describe('who can do what in a room', () => {
  // so that a new route can't be forgotten up there.
  it('leaves no route out', () => {
    const listed = routes.map(([method, path]) => `${method} ${path.replace(/\?.*/, '')}`);
    const served = [
      { at: '/rooms', router: roomRoutes },
      { at: '/sessions', router: sessionRoutes },
      { at: '', router: itemRoutes },
    ].flatMap(({ at, router }) =>
      router.stack.flatMap(({ route }) =>
        route ? route.stack.map(({ method }) => `${method} ${at}${route.path}`) : [],
      ),
    );
    const plain = (route: string) => route.replace(/\{\w+\}|:\w+/g, '*').replace(/\/$/, '');
    const known = new Set(listed.map(plain));
    const missing = new Set(served.map(plain).filter((route) => !known.has(route)));
    expect([...missing].sort()).toEqual([
      // about nobody's room in particular.
      'get /rooms',
      'get /sessions/active',
      'post /rooms',
      'post /rooms/*/files', // takes a form, see uploads.test.ts
      'post /rooms/*/leave', // the owner can't, see below
      'post /rooms/*/report/draft', // drafts.test.ts
      'post /rooms/join',
      'post /rooms/join/preview',
      'post /sessions/active/draft',
      'post /sessions/stop',
    ]);
  });

  it.each(routes)('%s %s is for %j', async (method, path, allowed, payload) => {
    for (const who of ['client', 'collaborator', 'outsider', 'removed', 'owner'] as const) {
      const { boss, roomId, fill } = await roomWithEverything();
      const person = await become(who, boss, roomId);
      const res = await request(app)
        [method](`/api/v1${fill(path)}`)
        .set('Authorization', person.bearer)
        .send(payload ? JSON.parse(fill(JSON.stringify(payload))) : undefined);

      const expected = (allowed as Who[]).includes(who);
      expect([who, res.status < 300]).toEqual([who, expected]);
      if (!expected) expect([who, res.status]).toEqual([who, 403]);
    }
  });

  it.each(routes)('%s %s needs a token', async (method, path, _allowed, payload) => {
    const url = path.replace(/\{\w+\}/g, String(new Types.ObjectId()));
    const res = await request(app)[method](`/api/v1${url}`).send(payload);
    expect(res.status).toBe(401);
  });

  it.each(routes.filter(([, path]) => path.includes('{')))(
    '%s %s says 404 for an id that is not one',
    async (method, path, _allowed, payload) => {
      const { bearer } = await newUser();
      const res = await request(app)
        [method](`/api/v1${path.replace(/\{\w+\}/g, 'not-an-id')}`)
        .set('Authorization', bearer)
        .send(payload);
      expect(res.status).toBe(404);
    },
  );
});

describe('an archived room', () => {
  const open = (method: Method, path: string) =>
    method === 'get' || /members|invites|shares|report/.test(path) || path === '/rooms/{room}';

  it.each(routes)('%s %s', async (method, path, _allowed, payload) => {
    const { boss, roomId, fill } = await roomWithEverything();
    await roomService.updateRoom(boss.id, roomId, { archived: true });
    const res = await request(app)
      [method](`/api/v1${fill(path)}`)
      .set('Authorization', boss.bearer)
      .send(payload ? JSON.parse(fill(JSON.stringify(payload))) : undefined);
    if (open(method, path)) expect(res.status).toBeLessThan(300);
    else expect([res.status, res.body.error?.message]).toEqual([400, 'this room is archived']);
  });

  it('takes no uploads either, until it is brought back', async () => {
    const { boss, roomId } = await roomWithEverything();
    const upload = () =>
      request(app)
        .post(`/api/v1/rooms/${roomId}/files`)
        .set('Authorization', boss.bearer)
        .attach('file', Buffer.from('late'), 'late.txt');
    await roomService.updateRoom(boss.id, roomId, { archived: true });
    expect((await upload()).status).toBe(400);
    await roomService.updateRoom(boss.id, roomId, { archived: false });
    expect((await upload()).status).toBe(201);
  });

  it('ends the clocks that were running in it', async () => {
    const { owner: boss, roomId } = await newRoom();
    const member = await addMember(boss.id, roomId);
    await sessionService.startSession(member.id, roomId, { intent: 'still going' });
    await roomService.updateRoom(boss.id, roomId, { archived: true });
    expect(await sessionService.getActiveSession(member.id)).toBeNull();
    const [last] = await sessionService.listRoomSessions(boss.id, roomId, { limit: 1 });
    expect(last).toMatchObject({ intent: 'still going', endTime: expect.any(String) });
  });
});

describe('money', () => {
  it('is only ever shown to the owner', async () => {
    const { boss, roomId } = await roomWithEverything();
    await roomService.updateRoom(boss.id, roomId, { hourlyRate: 7300, clientDetails: 'secret co' });
    for (const role of ['collaborator', 'client'] as const) {
      const { bearer } = await addMember(boss.id, roomId, role);
      for (const path of [
        '/rooms',
        `/rooms/${roomId}`,
        `/rooms/${roomId}/sessions`,
        `/rooms/${roomId}/report?${range}`,
        `/rooms/${roomId}/report.csv?${range}`,
        '/users/me/today',
      ]) {
        const res = await request(app).get(`/api/v1${path}`).set('Authorization', bearer);
        expect(res.status).toBe(200);
        expect(res.text).not.toContain('73.00');
        expect(res.text).not.toContain('7300');
        expect(res.text).not.toContain('secret co');
      }
    }
  });
});

describe('people', () => {
  it('stops the timer of someone who is removed', async () => {
    const { owner: boss, roomId } = await newRoom();
    const member = await addMember(boss.id, roomId);
    await sessionService.startSession(member.id, roomId, { intent: 'still going' });
    await roomService.removeMember(boss.id, roomId, member.id);
    expect(await sessionService.getActiveSession(member.id)).toBeNull();
  });

  it('can leave, unless they own the room, and are out from then on', async () => {
    const { owner: boss, roomId } = await newRoom();
    const guest = await addMember(boss.id, roomId, 'client');
    const leave = () =>
      request(app).post(`/api/v1/rooms/${roomId}/leave`).set('Authorization', guest.bearer);
    expect((await leave()).status).toBe(204);
    expect((await leave()).status).toBe(403);
    const list = await request(app).get('/api/v1/rooms').set('Authorization', guest.bearer);
    expect(list.body.rooms).toEqual([]);
  });

  it('cannot remove or demote the owner, and the owner cannot leave', async () => {
    const { owner: boss, roomId } = await newRoom();
    await expect(roomService.removeMember(boss.id, roomId, boss.id)).rejects.toThrow('owner');
    await expect(roomService.setMemberRole(boss.id, roomId, boss.id, 'client')).rejects.toThrow('owner');
    await expect(roomService.leaveRoom(boss.id, roomId)).rejects.toThrow('owner');
  });

  it('lets a member edit their own time but not that of a colleague', async () => {
    const { owner: boss, roomId } = await newRoom();
    const [a, b] = [await addMember(boss.id, roomId), await addMember(boss.id, roomId)];
    const mine = await sessionService.createEntry(a.id, { roomId, ...entry });
    await expect(sessionService.updateEntry(b.id, mine.id, { intent: 'x' })).rejects.toThrow('cannot');
    await expect(sessionService.deleteEntry(b.id, mine.id)).rejects.toThrow('cannot');
    await sessionService.updateEntry(a.id, mine.id, { intent: 'fixed' });
  });

  it('only accepts tasks from the same room on an entry', async () => {
    const { owner: boss, roomId } = await newRoom();
    const elsewhere = await newRoom();
    const task = await taskService.createTask(elsewhere.owner.id, elsewhere.roomId, { title: 'x' });
    await expect(
      sessionService.createEntry(boss.id, { roomId, ...entry, linkedTaskId: task.id }),
    ).rejects.toThrow('does not belong');
    await expect(
      sessionService.startSession(boss.id, roomId, { intent: 'x', linkedTaskId: task.id }),
    ).rejects.toThrow('does not belong');
  });
});

describe('whether an hour is billed', () => {
  const read = async (bearer: string, path: string) =>
    (await request(app).get(`/api/v1${path}`).set('Authorization', bearer).expect(200)).body;
  const said = /"billable":(true|false)|"field":"billable"/;

  async function roomWithClient() {
    const { owner: boss, roomId } = await newRoom();
    const worker = await addMember(boss.id, roomId);
    const client = await addMember(boss.id, roomId, 'client');
    const task = await taskService.createTask(boss.id, roomId, { title: 'a task' });
    const add = (who: string) =>
      sessionService.createEntry(who, { roomId, ...entry, linkedTaskId: task.id });
    return { boss, worker, client, roomId, task, add };
  }

  it('is told to the people who work in the room and not to its client', async () => {
    const { boss, worker, client, roomId, task, add } = await roomWithClient();
    const { id } = await add(boss.id);
    await sessionService.updateEntry(boss.id, id, { intent: 'renamed', billable: false });
    for (const path of [
      `/rooms/${roomId}/sessions`,
      `/rooms/${roomId}/report?${range}`,
      `/tasks/${task.id}/sessions`,
      `/sessions/${id}/changes`,
    ]) {
      for (const { bearer } of [boss, worker]) {
        expect([path, JSON.stringify(await read(bearer, path))]).toEqual([
          path,
          expect.stringMatching(said),
        ]);
      }
      const shown = JSON.stringify(await read(client.bearer, path));
      expect([path, said.test(shown)]).toEqual([path, false]);
      expect(shown).toContain('renamed');
    }
    const csv = await request(app)
      .get(`/api/v1/rooms/${roomId}/report.csv?${range}`)
      .set('Authorization', client.bearer);
    expect(csv.text).toContain('renamed');
    expect(csv.text).not.toContain('billable');
  });

  it('changes without leaving a mark a client could wonder about', async () => {
    const { boss, worker, client, roomId, add } = await roomWithClient();
    const { id } = await add(boss.id);
    await sessionService.updateEntry(boss.id, id, { billable: false });

    const history = async (bearer: string) =>
      (await read(bearer, `/sessions/${id}/changes`)).changes.map((c: { kind: string }) => c.kind);
    expect(await history(worker.bearer)).toEqual(['created', 'edited']);
    expect(await history(client.bearer)).toEqual(['created']);

    const { sessions } = await read(client.bearer, `/rooms/${roomId}/sessions`);
    expect(sessions[0]).toMatchObject({ billable: null, editedAt: null });
    await activityLog.settled();
    const { activity } = await read(client.bearer, `/rooms/${roomId}/activity`);
    expect(activity.map((a: { type: string }) => a.type)).not.toContain('session_edited');
  });

  it('goes with the role, for your own old entries too', async () => {
    const { boss, worker, roomId, add } = await roomWithClient();
    await add(worker.id);
    const mine = async () => (await read(worker.bearer, `/users/me/timesheet?${range}`)).entries[0];
    expect(await mine()).toMatchObject({ billable: true, linkedTask: { title: 'a task' } });
    await roomService.setMemberRole(boss.id, roomId, worker.id, 'client');
    expect(await mine()).toMatchObject({ billable: null, linkedTask: { title: 'a task' } });
    // whoever left keeps the hours, but not a view of what became of the task.
    await roomService.setMemberRole(boss.id, roomId, worker.id, 'collaborator');
    await roomService.removeMember(boss.id, roomId, worker.id);
    expect(await mine()).toMatchObject({ billable: true, linkedTask: null });
  });
});
