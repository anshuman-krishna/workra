import { describe, expect, it } from 'vitest';
import { addDays, weekStart } from '@workra/shared';
import { keepsTime } from '../../src/services/access.js';
import * as activityLog from '../../src/services/activity-log.service.js';
import * as calendarService from '../../src/services/calendar.service.js';
import * as eventService from '../../src/services/event.service.js';
import * as messageService from '../../src/services/message.service.js';
import * as roomService from '../../src/services/room.service.js';
import { search } from '../../src/services/search.service.js';
import * as sessionService from '../../src/services/session.service.js';
import * as taskService from '../../src/services/task.service.js';
import { dayIn } from '../../src/utils/dates.js';
import { addMember, newRoom, newUser, useDatabase } from '../setup.js';

useDatabase();

describe('today', () => {
  const today = dayIn('UTC', new Date());

  it('is quiet when nothing happened', async () => {
    const { owner } = await newRoom();
    const res = await calendarService.getToday(owner.id, 'UTC');
    expect(res).toMatchObject({ date: today, sentence: 'nothing tracked yet.', entries: [], upcoming: [] });
    expect(res.week.map((d) => d.date)[0]).toBe(weekStart(today));
    expect(res.week).toHaveLength(7);
  });

  it('gathers what is due, soonest first, from your rooms only', async () => {
    const { owner, roomId } = await newRoom('mine');
    const stranger = await newRoom('not mine');
    const event = (who: string, room: string, title: string, offset: number) =>
      eventService.createEvent(who, room, { title, type: 'meeting', date: addDays(today, offset) });
    await event(owner.id, roomId, 'next week', 7);
    await event(owner.id, roomId, 'far off', 40);
    await event(stranger.owner.id, stranger.roomId, 'private', 1);
    await taskService.createTask(owner.id, roomId, {
      title: 'overdue',
      assignedTo: owner.id,
      dueDate: addDays(today, -3),
    });
    await taskService.createTask(owner.id, roomId, { title: 'nobody’s', dueDate: today });
    const { upcoming } = await calendarService.getToday(owner.id, 'UTC');
    expect(upcoming.map((u) => u.title)).toEqual(['overdue', 'next week']);
  });
});

describe('today, for a client', () => {
  const today = dayIn('UTC', new Date());

  it('is what is coming up and what the others did, not an empty timesheet', async () => {
    const { owner, roomId } = await newRoom('Harbour website');
    const client = await addMember(owner.id, roomId, 'client');
    const task = (title: string, offset: number) =>
      taskService.createTask(owner.id, roomId, {
        title,
        assignedTo: owner.id,
        dueDate: addDays(today, offset),
      });
    await task('route map', 4);
    await task('late already', -4);
    await sessionService.startSession(owner.id, roomId, { intent: 'draw the route map' });
    await sessionService.stopSession(owner.id);
    await messageService.sendMessage(client.id, roomId, { content: 'any news?' });
    await messageService.sendMessage(owner.id, roomId, { content: 'have a look at the map' });
    await activityLog.settled();

    expect(await keepsTime(client.id)).toBe(false);
    const res = await calendarService.getToday(client.id, 'UTC');
    expect(res.sentence).toBeNull();
    // being late is between the freelancer and their own list.
    expect(res.upcoming.map((u) => u.title)).toEqual(['route map']);
    expect(res.news.map((n) => [n.user.id, n.title, n.subtitle, n.roomName])).toEqual([
      [owner.id, 'sent a message', 'have a look at the map', 'Harbour website'],
      [owner.id, 'finished a session', 'draw the route map, 0m', 'Harbour website'],
      [owner.id, 'created a task', 'late already', 'Harbour website'],
      [owner.id, 'created a task', 'route map', 'Harbour website'],
    ]);
  });

  it('leaves out what you did yourself, and chats where you had the last word', async () => {
    const { owner, roomId } = await newRoom();
    const client = await addMember(owner.id, roomId, 'client');
    await taskService.createTask(owner.id, roomId, { title: 'mine' });
    await messageService.sendMessage(client.id, roomId, { content: 'hello?' });
    await messageService.sendMessage(owner.id, roomId, { content: 'hello' });
    await activityLog.settled();
    const { news } = await calendarService.getToday(owner.id, 'UTC');
    expect(news.map((n) => n.title)).toEqual(['joined the room']);
  });

  it('stops hearing from a room once out of it, or once it is archived', async () => {
    const { owner, roomId } = await newRoom();
    const client = await addMember(owner.id, roomId, 'client');
    await eventService.createEvent(owner.id, roomId, {
      title: 'call',
      type: 'meeting',
      date: addDays(today, 1),
    });
    await activityLog.settled();
    const seen = async () => {
      const res = await calendarService.getToday(client.id, 'UTC');
      return [res.upcoming.length, res.news.length];
    };
    expect(await seen()).toEqual([1, 1]);
    await roomService.updateRoom(owner.id, roomId, { archived: true });
    expect(await seen()).toEqual([0, 0]);
    await roomService.updateRoom(owner.id, roomId, { archived: false });
    await roomService.removeMember(owner.id, roomId, client.id);
    expect(await seen()).toEqual([0, 0]);
  });
});

describe('who has a timesheet', () => {
  it('is anyone with a room to work in, or with time from before', async () => {
    const { owner, roomId } = await newRoom();
    const worker = await addMember(owner.id, roomId);
    const stranger = await newUser();
    expect(await keepsTime(owner.id)).toBe(true);
    expect(await keepsTime(worker.id)).toBe(true);
    expect(await keepsTime(stranger.id)).toBe(false);

    await roomService.updateRoom(owner.id, roomId, { archived: true });
    expect(await keepsTime(owner.id)).toBe(true);
    await roomService.updateRoom(owner.id, roomId, { archived: false });

    await roomService.setMemberRole(owner.id, roomId, worker.id, 'client');
    expect(await keepsTime(worker.id)).toBe(false);
    await roomService.setMemberRole(owner.id, roomId, worker.id, 'collaborator');
    await sessionService.createEntry(worker.id, {
      roomId,
      intent: 'an hour',
      startTime: '2026-04-10T09:00:00Z',
      endTime: '2026-04-10T10:00:00Z',
    });
    await roomService.removeMember(owner.id, roomId, worker.id);
    expect(await keepsTime(worker.id)).toBe(true);
  });
});

describe('the hours of a room', () => {
  it('are added up per person, the running clock left out', async () => {
    const { owner, roomId } = await newRoom();
    const worker = await addMember(owner.id, roomId);
    const add = (who: string, day: number, hours: number) =>
      sessionService.createEntry(who, {
        roomId,
        intent: 'x',
        startTime: `2026-04-0${day}T09:00:00Z`,
        endTime: `2026-04-0${day}T${String(9 + hours).padStart(2, '0')}:00:00Z`,
      });
    await add(owner.id, 1, 1);
    await add(worker.id, 1, 2);
    await add(worker.id, 2, 3);
    await sessionService.startSession(owner.id, roomId, { intent: 'still going' });
    const hours = await sessionService.getRoomHours(owner.id, roomId);
    expect(hours.map((h) => [h.user.id, h.totalDuration / 3_600_000, h.sessionCount])).toEqual([
      [worker.id, 5, 2],
      [owner.id, 1, 1],
    ]);
  });
});

describe('the room calendar', () => {
  it('groups by the viewer’s days', async () => {
    const { owner, roomId } = await newRoom();
    await sessionService.createEntry(owner.id, {
      roomId,
      intent: 'late',
      startTime: '2026-04-10T23:30:00Z',
      endTime: '2026-04-11T00:30:00Z',
    });
    const days = async (tz: string) =>
      (
        await calendarService.getRoomCalendar(owner.id, roomId, {
          from: '2026-04-01',
          to: '2026-04-30',
          tz,
        })
      ).days;
    expect((await days('UTC'))[0]).toMatchObject({ date: '2026-04-10', totalDuration: 3_600_000 });
    expect((await days('Europe/Paris'))[0].date).toBe('2026-04-11');
  });
});

describe('search', () => {
  it('finds rooms, tasks and time, only where you are a member', async () => {
    const { owner, roomId } = await newRoom('Harbour website');
    await taskService.createTask(owner.id, roomId, { title: 'harbour logo' });
    await sessionService.startSession(owner.id, roomId, { intent: 'sketch the harbour map' });
    const client = await addMember(owner.id, roomId, 'client');
    const stranger = await newUser();

    const kinds = async (userId: string) => (await search(userId, 'HARBOUR')).map((r) => r.kind);
    expect(await kinds(owner.id)).toEqual(['room', 'task', 'session']);
    expect(await kinds(client.id)).toEqual(['room', 'task', 'session']);
    expect(await kinds(stranger.id)).toEqual([]);

    await roomService.removeMember(owner.id, roomId, client.id);
    expect(await kinds(client.id)).toEqual([]);
  });

  it('takes the text literally', async () => {
    const { owner, roomId } = await newRoom();
    await taskService.createTask(owner.id, roomId, { title: 'cost (v2) 50%.' });
    expect(await search(owner.id, '.*')).toEqual([]);
    expect(await search(owner.id, '(v2) 50%.')).toHaveLength(1);
    const started = Date.now();
    await search(owner.id, '(a+)+$'.repeat(10));
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
