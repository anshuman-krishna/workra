import { describe, expect, it } from 'vitest';
import { addDays, weekStart } from '@workra/shared';
import * as calendarService from '../../src/services/calendar.service.js';
import * as eventService from '../../src/services/event.service.js';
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
