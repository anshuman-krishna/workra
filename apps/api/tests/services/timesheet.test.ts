import { describe, expect, it } from 'vitest';
import { Session } from '../../src/models/session.model.js';
import { SessionChange } from '../../src/models/session-change.model.js';
import { timesheetCsv } from '../../src/services/export.service.js';
import * as roomService from '../../src/services/room.service.js';
import * as sessionService from '../../src/services/session.service.js';
import { addMember, newRoom, useDatabase } from '../setup.js';

useDatabase();

const at = (time: string, day = '2026-04-10') => `${day}T${time}:00Z`;

async function logged(start: string, end: string, extra: { intent?: string } = {}) {
  const { owner, roomId } = await newRoom();
  const add = (from: string, to: string, intent = 'work') =>
    sessionService.createEntry(owner.id, { roomId, intent, startTime: at(from), endTime: at(to) });
  return { owner, roomId, add, entry: await add(start, end, extra.intent) };
}

describe('entries typed in by hand', () => {
  it('are marked as such and get a duration', async () => {
    const { entry } = await logged('09:00', '10:30');
    expect(entry).toMatchObject({ source: 'manual', duration: 90 * 60_000, editedAt: null });
  });

  it('cannot overlap, but can touch', async () => {
    const { add } = await logged('09:00', '10:00', { intent: 'first' });
    await expect(add('09:30', '09:45')).rejects.toThrow('overlaps with "first"');
    await expect(add('08:00', '11:00')).rejects.toThrow('overlaps');
    await expect(add('09:00', '10:00')).rejects.toThrow('overlaps');
    await add('10:00', '11:00');
    await add('08:00', '09:00');
  });

  it('cannot overlap a running timer', async () => {
    const { owner, roomId } = await newRoom();
    await sessionService.startSession(owner.id, roomId, { intent: 'now' });
    await Session.updateMany({}, { $set: { startTime: new Date(Date.now() - 3_600_000) } });
    await expect(
      sessionService.createEntry(owner.id, {
        roomId,
        intent: 'x',
        startTime: new Date(Date.now() - 1_800_000).toISOString(),
        endTime: new Date(Date.now() - 600_000).toISOString(),
      }),
    ).rejects.toThrow('overlaps with "now"');
  });

  it('have to make sense', async () => {
    const { owner, roomId, add } = await logged('09:00', '10:00');
    await expect(add('12:00', '11:00')).rejects.toThrow('end after it starts');
    const make = (startTime: string, endTime: string) =>
      sessionService.createEntry(owner.id, { roomId, intent: 'x', startTime, endTime });
    await expect(make(at('00:00', '2026-04-11'), at('00:01', '2026-04-12'))).rejects.toThrow('24 hours');
    const soon = (ms: number) => new Date(Date.now() + ms).toISOString();
    await expect(make(soon(600_000), soon(1_200_000))).rejects.toThrow('future');
  });

  it('are refused in an archived room', async () => {
    const { owner, roomId, add } = await logged('09:00', '10:00');
    await roomService.updateRoom(owner.id, roomId, { archived: true });
    await expect(add('11:00', '12:00')).rejects.toThrow('archived');
    await expect(
      sessionService.startSession(owner.id, roomId, { intent: 'x' }),
    ).rejects.toThrow('archived');
  });
});

describe('the edit trail', () => {
  it('keeps who changed what, and from what', async () => {
    const { owner, entry } = await logged('09:00', '10:00');
    const edited = await sessionService.updateEntry(owner.id, entry.id, {
      endTime: at('11:00'),
      billable: false,
      intent: entry.intent,
    });
    expect(edited.duration).toBe(2 * 3_600_000);
    expect(edited.editedAt).not.toBeNull();

    const changes = await sessionService.listChanges(owner.id, entry.id);
    expect(changes.map((c) => c.kind)).toEqual(['created', 'edited']);
    expect(changes[1].by.displayName).toBe('the owner');
    expect(changes[1].changes).toEqual([
      { field: 'billable', from: true, to: false },
      { field: 'endTime', from: '2026-04-10T10:00:00.000Z', to: '2026-04-10T11:00:00.000Z' },
    ]);
  });

  it('does not log an edit that changed nothing', async () => {
    const { owner, entry } = await logged('09:00', '10:00');
    await sessionService.updateEntry(owner.id, entry.id, { intent: entry.intent });
    expect(await sessionService.listChanges(owner.id, entry.id)).toHaveLength(1);
  });

  it('shows the room owner editing a member’s time', async () => {
    const { owner, roomId } = await newRoom();
    const member = await addMember(owner.id, roomId);
    const entry = await sessionService.createEntry(member.id, {
      roomId,
      intent: 'theirs',
      startTime: at('09:00'),
      endTime: at('10:00'),
    });
    await sessionService.updateEntry(owner.id, entry.id, { billable: false });
    const changes = await sessionService.listChanges(member.id, entry.id);
    expect(changes[1].by.id).toBe(owner.id);
  });

  it('outlives a deleted entry', async () => {
    const { owner, entry } = await logged('09:00', '10:00');
    await sessionService.deleteEntry(owner.id, entry.id);
    const last = await SessionChange.findOne({ sessionId: entry.id, kind: 'deleted' }).lean();
    expect(last?.changes).toContainEqual({ field: 'intent', from: 'work', to: null });
  });

  it('checks overlap when an entry is moved, ignoring itself', async () => {
    const { owner, entry, add } = await logged('09:00', '10:00');
    await add('10:00', '11:00', 'next');
    await sessionService.updateEntry(owner.id, entry.id, { startTime: at('08:30') });
    await expect(
      sessionService.updateEntry(owner.id, entry.id, { endTime: at('10:15') }),
    ).rejects.toThrow('overlaps with "next"');
  });
});

describe('the running timer', () => {
  it('can be stopped at the time the work really ended', async () => {
    const { owner, roomId } = await newRoom();
    await sessionService.startSession(owner.id, roomId, { intent: 'forgot about this' });
    const start = new Date(Date.now() - 5 * 3_600_000);
    await Session.updateMany({}, { $set: { startTime: start } });
    const early = new Date(start.getTime() - 1000).toISOString();
    await expect(sessionService.stopSession(owner.id, undefined, early)).rejects.toThrow('before');
    const end = new Date(start.getTime() + 3_600_000).toISOString();
    const stopped = await sessionService.stopSession(owner.id, 'done', end);
    expect(stopped).toMatchObject({ duration: 3_600_000, summary: 'done', endTime: end });
  });

  it('is one per person even when two tabs press start together', async () => {
    const { owner, roomId } = await newRoom();
    const results = await Promise.allSettled(
      ['a', 'b', 'c'].map((intent) => sessionService.startSession(owner.id, roomId, { intent })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await Session.countDocuments({ endTime: null })).toBe(1);
  });

  it('can have its start moved, but not its end', async () => {
    const { owner, roomId } = await newRoom();
    const running = await sessionService.startSession(owner.id, roomId, { intent: 'x' });
    const earlier = new Date(Date.now() - 900_000).toISOString();
    const moved = await sessionService.updateEntry(owner.id, running.id, { startTime: earlier });
    expect(moved).toMatchObject({ startTime: earlier, endTime: null, duration: null });
    await expect(
      sessionService.updateEntry(owner.id, running.id, { endTime: new Date().toISOString() }),
    ).rejects.toThrow('stop the timer');
  });
});

describe('a week', () => {
  it('sorts entries into the days of the viewer’s own calendar', async () => {
    const { owner, roomId } = await newRoom('kitchen site');
    await sessionService.createEntry(owner.id, {
      roomId,
      intent: 'late one',
      startTime: '2026-04-10T23:30:00Z',
      endTime: '2026-04-11T00:30:00Z',
    });
    const week = (tz: string) =>
      sessionService.getTimesheet(owner.id, { from: '2026-04-06', to: '2026-04-12', tz });
    expect((await week('Europe/Paris')).entries[0]).toMatchObject({
      day: '2026-04-11',
      roomName: 'kitchen site',
    });
    expect((await week('America/New_York')).entries[0].day).toBe('2026-04-10');
  });

  it('exports with local times', async () => {
    const { owner } = await logged('09:00', '10:30', { intent: '=cmd()' });
    const csv = await timesheetCsv(owner.id, {
      from: '2026-04-10',
      to: '2026-04-10',
      tz: 'Asia/Kolkata',
    });
    expect(csv.split('\r\n')[1]).toBe("2026-04-10,14:30,16:00,1.50,a room,'=cmd(),,,yes");
  });
});
