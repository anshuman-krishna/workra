import { can, type PublicRoom, type PublicSession } from '@workra/shared';

// what to offer someone. the api has the last word, this only keeps the interface honest.

// rooms you can put time into.
export const workRooms = (rooms: PublicRoom[]) =>
  rooms.filter((r) => can(r.role, 'time.track', r.archived));

// your own finished entries, as long as the room is open and you still work in it.
export const mayChange = (entry: Pick<PublicSession, 'endTime' | 'roomId'>, rooms: PublicRoom[]) =>
  entry.endTime !== null && workRooms(rooms).some((r) => r.id === entry.roomId);

// someone who is only ever a client has no use for a timesheet.
export const menuFor = ({ admin, keepsTime }: { admin: boolean; keepsTime: boolean }) => [
  'today',
  ...(keepsTime ? ['timesheet', 'calendar'] : []),
  'rooms',
  ...(admin ? ['admin'] : []),
];
