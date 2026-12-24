import type { PublicRoom, RoomRole } from '@workra/shared';
import { describe, expect, it } from 'vitest';
import { mayChange, menuFor, workRooms } from '../lib/may';

const room = (id: string, role: RoomRole, archived = false): PublicRoom => ({
  id,
  name: id,
  ownerId: 'someone',
  role,
  memberCount: 2,
  archived,
  createdAt: '2026-01-01T00:00:00Z',
  billing: null,
});
const rooms = [
  room('mine', 'owner'),
  room('theirs', 'collaborator'),
  room('as a client', 'client'),
  room('old', 'owner', true),
];

describe('what to offer', () => {
  it('is a clock for the rooms you work in and that are open', () => {
    expect(workRooms(rooms).map((r) => r.id)).toEqual(['mine', 'theirs']);
    expect(workRooms([])).toEqual([]);
  });

  it('is a change to a finished entry in one of those', () => {
    const may = (roomId: string, endTime: string | null = '2026-12-24T10:00:00Z') =>
      mayChange({ roomId, endTime }, rooms);
    expect(may('mine')).toBe(true);
    expect(may('theirs')).toBe(true);
    expect(may('as a client')).toBe(false);
    expect(may('old')).toBe(false);
    expect(may('one you left')).toBe(false);
    expect(may('mine', null)).toBe(false);
  });

  it('is a timesheet only to those who keep time', () => {
    expect(menuFor({ admin: false, keepsTime: true })).toEqual([
      'today',
      'timesheet',
      'calendar',
      'rooms',
    ]);
    expect(menuFor({ admin: false, keepsTime: false })).toEqual(['today', 'rooms']);
    expect(menuFor({ admin: true, keepsTime: false })).toEqual(['today', 'rooms', 'admin']);
  });
});
