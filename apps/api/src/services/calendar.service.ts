import { Types } from 'mongoose';
import type {
  CalendarDay,
  DashboardCalendarDay,
  DayRange,
  RoomCalendarResponse,
  TodayResponse,
} from '@workra/shared';
import { addDays, formatDuration, weekStart } from '@workra/shared';
import { EventModel } from '../models/event.model.js';
import { Membership } from '../models/membership.model.js';
import { Room } from '../models/room.model.js';
import { Session } from '../models/session.model.js';
import { Task } from '../models/task.model.js';
import { dayIn, instantsOf } from '../utils/dates.js';
import { assertCan, keepsTime } from './access.js';
import { news } from './activity-log.service.js';
import { listEvents } from './event.service.js';
import { getTimesheet, weekOf } from './session.service.js';

const byDay = (field: string, tz: string) => ({
  $dateToString: { format: '%Y-%m-%d', date: field, timezone: tz },
});

export async function getRoomCalendar(
  userId: string,
  roomId: string,
  range: DayRange,
): Promise<RoomCalendarResponse> {
  await assertCan(userId, roomId, 'room.read');
  const { start, end } = instantsOf(range);
  const id = new Types.ObjectId(roomId);
  const [tracked, completed, events] = await Promise.all([
    Session.aggregate<{ _id: string; totalDuration: number; sessionCount: number }>([
      { $match: { roomId: id, endTime: { $ne: null }, startTime: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: byDay('$startTime', range.tz),
          totalDuration: { $sum: '$duration' },
          sessionCount: { $sum: 1 },
        },
      },
    ]),
    Task.aggregate<{ _id: string; count: number }>([
      { $match: { roomId: id, completedAt: { $gte: start, $lt: end } } },
      { $group: { _id: byDay('$completedAt', range.tz), count: { $sum: 1 } } },
    ]),
    listEvents(userId, roomId, { from: range.from, to: range.to }),
  ]);

  const days = new Map<string, CalendarDay>();
  for (const { _id: date, totalDuration, sessionCount } of tracked) {
    days.set(date, { date, totalDuration, sessionCount, completedTaskCount: 0 });
  }
  for (const { _id: date, count } of completed) {
    const day = days.get(date) ?? { date, totalDuration: 0, sessionCount: 0, completedTaskCount: 0 };
    days.set(date, { ...day, completedTaskCount: count });
  }
  return {
    days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    events,
  };
}

async function roomNames(ids: Types.ObjectId[]): Promise<(id: Types.ObjectId) => string> {
  const rooms = await Room.find({ _id: { $in: ids } }).select('name').lean();
  const names = new Map(rooms.map((r) => [String(r._id), r.name]));
  return (id) => names.get(String(id)) ?? 'deleted room';
}

export async function getMyCalendar(
  userId: string,
  range: DayRange,
): Promise<DashboardCalendarDay[]> {
  const { start, end } = instantsOf(range);
  const rows = await Session.aggregate<{
    _id: { date: string; roomId: Types.ObjectId };
    totalDuration: number;
    sessionCount: number;
  }>([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        endTime: { $ne: null },
        startTime: { $gte: start, $lt: end },
      },
    },
    {
      $group: {
        _id: { date: byDay('$startTime', range.tz), roomId: '$roomId' },
        totalDuration: { $sum: '$duration' },
        sessionCount: { $sum: 1 },
      },
    },
    { $sort: { '_id.date': 1, totalDuration: -1 } },
  ]);
  const nameOf = await roomNames(rows.map((r) => r._id.roomId));

  const days = new Map<string, DashboardCalendarDay>();
  for (const { _id, totalDuration, sessionCount } of rows) {
    const day = days.get(_id.date) ?? { date: _id.date, totalDuration: 0, sessionCount: 0, rooms: [] };
    day.totalDuration += totalDuration;
    day.sessionCount += sessionCount;
    day.rooms.push({ roomId: String(_id.roomId), roomName: nameOf(_id.roomId), totalDuration });
    days.set(_id.date, day);
  }
  return [...days.values()];
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export async function getToday(userId: string, tz: string): Promise<TodayResponse> {
  const date = dayIn(tz, new Date());
  const monday = weekStart(date);
  const today: DayRange = { from: date, to: date, tz };
  const { start, end } = instantsOf(today);
  const horizon = new Date(addDays(date, 14));

  const memberships = await Membership.find({ userId }).select('roomId role').lean();
  const rooms = await Room.find({
    _id: { $in: memberships.map((m) => m.roomId) },
    archivedAt: null,
  })
    .select('name')
    .lean();
  const names = new Map(rooms.map((r) => [String(r._id), r.name]));
  const inRooms = { roomId: { $in: rooms.map((r) => r._id) } };
  const asClient = memberships.filter((m) => m.role === 'client').map((m) => m.roomId);

  const [keeps, { entries }, week, completed, events, due, latest] = await Promise.all([
    keepsTime(userId),
    getTimesheet(userId, today),
    getMyCalendar(userId, weekOf(monday, tz)),
    Task.find({ ...inRooms, assignedTo: userId, completedAt: { $gte: start, $lt: end } })
      .select('title roomId')
      .limit(50)
      .lean(),
    EventModel.find({ ...inRooms, date: { $gte: new Date(date), $lte: horizon } })
      .sort({ date: 1 })
      .limit(20)
      .lean(),
    Task.find({
      ...inRooms,
      status: { $ne: 'done' },
      $or: [
        // overdue ones stay on the list until they're done.
        { assignedTo: userId, dueDate: { $ne: null, $lte: horizon } },
        // a client isn't the one doing them, but may want to know when.
        { roomId: { $in: asClient }, dueDate: { $gte: new Date(date), $lte: horizon } },
      ],
    })
      .sort({ dueDate: 1 })
      .limit(20)
      .lean(),
    news(userId, names, new Date(addDays(date, -14)), 12),
  ]);

  const finished = entries.filter((e) => e.endTime !== null);
  const total = finished.reduce((sum, e) => sum + (e.duration ?? 0), 0);
  const sentence = [
    finished.length > 0
      ? `${formatDuration(total)} so far, in ${plural(finished.length, 'session')}.`
      : 'nothing tracked yet.',
    completed.length > 0 ? `${plural(completed.length, 'task')} finished.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const where = (x: { roomId: Types.ObjectId }) => ({
    roomId: String(x.roomId),
    roomName: names.get(String(x.roomId)) ?? '',
  });

  return {
    date,
    tz,
    sentence: keeps ? sentence : null,
    entries,
    completedTasks: completed.map((t) => ({ id: String(t._id), ...where(t), title: t.title })),
    week: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i);
      return { date: day, totalDuration: week.find((d) => d.date === day)?.totalDuration ?? 0 };
    }),
    news: latest,
    upcoming: [
      ...events.map((e) => ({
        kind: 'event' as const,
        id: String(e._id),
        ...where(e),
        title: e.title,
        label: e.type,
        date: e.date.toISOString().slice(0, 10),
      })),
      ...due.map((t) => ({
        kind: 'task' as const,
        id: String(t._id),
        ...where(t),
        title: t.title,
        label: 'task due',
        date: (t.dueDate as Date).toISOString().slice(0, 10),
      })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
