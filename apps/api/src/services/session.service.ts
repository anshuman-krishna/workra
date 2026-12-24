import { Types } from 'mongoose';
import {
  MAX_ENTRY_MS,
  addDays,
  can,
  type CreateEntryInput,
  type DayRange,
  type ListSessionsQuery,
  type PersonHours,
  type PublicMember,
  type PublicSession,
  type SessionChange as PublicChange,
  type StartSessionInput,
  type TaskRef,
  type TimesheetResponse,
  type UpdateEntryInput,
} from '@workra/shared';
import { Membership } from '../models/membership.model.js';
import { Room } from '../models/room.model.js';
import { Session, type ISession, type SessionDoc } from '../models/session.model.js';
import { SessionChange } from '../models/session-change.model.js';
import { Task } from '../models/task.model.js';
import { tellRoom, tellUser } from '../realtime/emit.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { dayIn, instantsOf } from '../utils/dates.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { loadPeople } from './people.js';

// clocks on laptops drift. a timer started "a minute from now" is not worth an error.
const CLOCK_SLACK = 60_000;

function toPublicSession(
  session: ISession,
  user: PublicMember,
  linkedTask: TaskRef | null,
  showBillable: boolean,
): PublicSession {
  return {
    id: String(session._id),
    roomId: String(session.roomId),
    user,
    startTime: session.startTime.toISOString(),
    endTime: session.endTime?.toISOString() ?? null,
    duration: session.duration ?? null,
    intent: session.intent,
    summary: session.summary ?? null,
    linkedTask,
    billable: showBillable ? (session.billable ?? true) : null,
    source: session.source ?? 'timer',
    editedAt: session.editedAt?.toISOString() ?? null,
    createdAt: session.createdAt.toISOString(),
  };
}

// the second argument has no default on purpose: whoever sends entries out has to say who is
// reading them.
export async function toPublicSessions(
  sessions: ISession[],
  showBillable: (session: ISession) => boolean,
): Promise<PublicSession[]> {
  const taskIds = [...new Set(sessions.flatMap((s) => (s.linkedTaskId ? [s.linkedTaskId] : [])))];
  const [person, tasks] = await Promise.all([
    loadPeople(sessions.map((s) => s.userId)),
    Task.find({ _id: { $in: taskIds } }).select('title status').lean(),
  ]);
  const taskById = new Map(
    tasks.map((t): [string, TaskRef] => [
      String(t._id),
      { id: String(t._id), title: t.title, status: t.status },
    ]),
  );
  return sessions.map((s) =>
    toPublicSession(
      s,
      person(s.userId),
      taskById.get(String(s.linkedTaskId)) ?? null,
      showBillable(s),
    ),
  );
}

// for answers to people who just changed the entry, or whose timer it is.
const present = async (session: ISession) => (await toPublicSessions([session], () => true))[0];

function announce(session: ISession): void {
  tellRoom(session.roomId, 'sessions');
  tellUser(session.userId, 'timer');
}

// what an hour costs right now. it's written onto the entry, so a later rate can't change it.
async function rateIn(roomId: string): Promise<number | null> {
  const room = await Room.findById(roomId).select('hourlyRate').lean();
  return room?.hourlyRate ?? null;
}

async function taskIn(
  roomId: string | Types.ObjectId,
  taskId: string | null | undefined,
): Promise<Types.ObjectId | null> {
  if (!taskId) return null;
  const task = await Task.exists({ _id: toId(taskId, 'task'), roomId });
  if (!task) throw badRequest('task does not belong to this room');
  return task._id;
}

export async function startSession(
  userId: string,
  roomId: string,
  input: Omit<StartSessionInput, 'roomId'>,
): Promise<PublicSession> {
  await assertCan(userId, roomId, 'time.track');
  const linkedTaskId = await taskIn(roomId, input.linkedTaskId);

  let session: SessionDoc;
  try {
    session = await Session.create({
      userId,
      roomId,
      startTime: new Date(),
      intent: input.intent,
      linkedTaskId,
      billable: input.billable ?? true,
      rate: await rateIn(roomId),
    });
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('you already have an active session');
    throw err;
  }

  void activityLog.record({
    userId,
    roomId,
    type: 'session_started',
    entityId: session._id,
    metadata: { intent: input.intent },
  });
  announce(session);
  return present(session);
}

export async function stopSession(
  userId: string,
  summary?: string,
  endTime?: string,
): Promise<PublicSession> {
  const active = await Session.findOne({ userId, endTime: null });
  if (!active) throw badRequest('no active session to stop');

  const now = Date.now();
  const end = endTime ? Date.parse(endTime) : now;
  if (end < active.startTime.getTime()) throw badRequest('that is before the session started');
  if (end > now + CLOCK_SLACK) throw badRequest('that is in the future');

  active.endTime = new Date(Math.min(end, now));
  active.duration = active.endTime.getTime() - active.startTime.getTime();
  if (summary !== undefined) active.summary = summary;
  await active.save();

  void activityLog.record({
    userId,
    roomId: active.roomId,
    type: 'session_completed',
    entityId: active._id,
    metadata: { intent: active.intent, duration: active.duration },
  });
  announce(active);
  return present(active);
}

// for when a room is archived, or someone in it loses the right to track time there.
export async function closeTimersIn(roomId: string, userId?: string): Promise<void> {
  const running = await Session.find({ roomId, endTime: null, ...(userId && { userId }) })
    .select('userId')
    .lean();
  await Promise.all(running.map((s) => stopSession(String(s.userId))));
}

export async function getActiveSession(userId: string): Promise<PublicSession | null> {
  const active = await Session.findOne({ userId, endTime: null }).lean();
  return active ? present(active) : null;
}

export async function listRoomSessions(
  userId: string,
  roomId: string,
  query: ListSessionsQuery,
): Promise<PublicSession[]> {
  const role = await assertCan(userId, roomId, 'room.read');
  const sessions = await Session.find({
    roomId,
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.from || query.to
      ? {
          startTime: {
            ...(query.from ? { $gte: new Date(query.from) } : {}),
            ...(query.to ? { $lte: new Date(query.to) } : {}),
          },
        }
      : {}),
  })
    .sort({ startTime: -1, _id: 1 })
    .limit(query.limit)
    .lean();
  return toPublicSessions(sessions, () => can(role, 'billable.read'));
}

export async function listSessionsForTask(
  userId: string,
  taskId: string,
): Promise<PublicSession[]> {
  const task = await Task.findById(toId(taskId, 'task')).select('roomId').lean();
  if (!task) throw notFound('task not found');
  const role = await assertCan(userId, task.roomId, 'room.read');
  const sessions = await Session.find({ linkedTaskId: task._id })
    .sort({ startTime: -1, _id: 1 })
    .limit(200)
    .lean();
  return toPublicSessions(sessions, () => can(role, 'billable.read'));
}

async function checkTimes(
  userId: string | Types.ObjectId,
  start: Date,
  end: Date,
  except?: Types.ObjectId,
): Promise<void> {
  const length = end.getTime() - start.getTime();
  if (length <= 0) throw badRequest('an entry has to end after it starts');
  if (length > MAX_ENTRY_MS) throw badRequest('an entry cannot be longer than 24 hours');
  if (end.getTime() > Date.now() + CLOCK_SLACK) throw badRequest('that is in the future');

  const clash = await Session.findOne({
    userId,
    ...(except ? { _id: { $ne: except } } : {}),
    startTime: { $lt: end },
    $or: [{ endTime: { $gt: start } }, { endTime: null }],
  })
    .select('intent')
    .lean();
  if (clash) throw conflict(`that overlaps with "${clash.intent}"`);
}

export async function createEntry(
  userId: string,
  input: CreateEntryInput,
): Promise<PublicSession> {
  await assertCan(userId, input.roomId, 'time.track');
  const startTime = new Date(input.startTime);
  const endTime = new Date(input.endTime);
  await checkTimes(userId, startTime, endTime);

  const session = await Session.create({
    userId,
    roomId: input.roomId,
    startTime,
    endTime,
    duration: endTime.getTime() - startTime.getTime(),
    intent: input.intent,
    summary: input.summary || null,
    linkedTaskId: await taskIn(input.roomId, input.linkedTaskId),
    billable: input.billable ?? true,
    rate: await rateIn(input.roomId),
    source: 'manual',
  });
  await SessionChange.create({
    sessionId: session._id,
    roomId: session.roomId,
    by: userId,
    kind: 'created',
  });
  void activityLog.record({
    userId,
    roomId: session.roomId,
    type: 'session_added',
    entityId: session._id,
    metadata: { intent: session.intent, duration: session.duration },
  });
  announce(session);
  return present(session);
}

// your own entries, or anyone's if you own the room.
async function editable(userId: string, sessionId: string): Promise<SessionDoc> {
  const session = await Session.findById(toId(sessionId, 'entry'));
  if (!session) throw notFound('entry not found');
  const mine = String(session.userId) === userId;
  await assertCan(userId, session.roomId, mine ? 'time.track' : 'time.edit_any');
  return session;
}

const AUDITED = [
  'intent',
  'summary',
  'linkedTaskId',
  'billable',
  'startTime',
  'endTime',
] as const satisfies ReadonlyArray<keyof ISession>;

function snapshot(session: SessionDoc): Record<(typeof AUDITED)[number], unknown> {
  const plain = JSON.parse(JSON.stringify(session.toObject())) as Record<string, unknown>;
  return Object.fromEntries(AUDITED.map((f) => [f, plain[f] ?? null])) as ReturnType<
    typeof snapshot
  >;
}

export async function updateEntry(
  userId: string,
  sessionId: string,
  input: UpdateEntryInput,
): Promise<PublicSession> {
  const session = await editable(userId, sessionId);
  const before = snapshot(session);

  if (input.intent !== undefined) session.intent = input.intent;
  if (input.summary !== undefined) session.summary = input.summary || null;
  if (input.billable !== undefined) session.billable = input.billable;
  if (input.linkedTaskId !== undefined) {
    session.linkedTaskId = await taskIn(session.roomId, input.linkedTaskId);
  }

  if (input.startTime || input.endTime) {
    const running = session.endTime === null;
    if (running && input.endTime) throw badRequest('stop the timer to set when it ended');
    const start = input.startTime ? new Date(input.startTime) : session.startTime;
    const end = input.endTime ? new Date(input.endTime) : (session.endTime ?? new Date());
    await checkTimes(session.userId, start, end, session._id);
    session.startTime = start;
    if (!running) {
      session.endTime = end;
      session.duration = end.getTime() - start.getTime();
    }
  }

  const after = snapshot(session);
  const changes = AUDITED.filter((f) => before[f] !== after[f]).map((field) => ({
    field,
    from: before[field],
    to: after[field],
  }));
  if (changes.length === 0) return present(session);

  // billing an hour or not changes nothing about the work. it goes in the history, but the
  // entry isn't called edited: a client would see that, and look for a change we don't show.
  const workChanged = changes.some((c) => c.field !== 'billable');
  if (workChanged) session.editedAt = new Date();
  await session.save();
  await SessionChange.create({
    sessionId: session._id,
    roomId: session.roomId,
    by: userId,
    kind: 'edited',
    changes,
  });
  if (workChanged) {
    void activityLog.record({
      userId,
      roomId: session.roomId,
      type: 'session_edited',
      entityId: session._id,
      metadata: { intent: session.intent },
    });
  }
  announce(session);
  return present(session);
}

export async function deleteEntry(userId: string, sessionId: string): Promise<void> {
  const session = await editable(userId, sessionId);
  const last = snapshot(session);
  await SessionChange.create({
    sessionId: session._id,
    roomId: session.roomId,
    by: userId,
    kind: 'deleted',
    changes: AUDITED.map((field) => ({ field, from: last[field], to: null })),
  });
  await session.deleteOne();
  void activityLog.record({
    userId,
    roomId: session.roomId,
    type: 'session_deleted',
    entityId: session._id,
    metadata: { intent: session.intent, duration: session.duration },
  });
  announce(session);
}

export async function listChanges(userId: string, sessionId: string): Promise<PublicChange[]> {
  const id = toId(sessionId, 'entry');
  const session = await Session.findById(id).select('roomId').lean();
  if (!session) throw notFound('entry not found');
  const role = await assertCan(userId, session.roomId, 'room.read');
  const rows = await SessionChange.find({ sessionId: id }).sort({ createdAt: 1 }).limit(200).lean();
  const person = await loadPeople(rows.map((r) => r.by));
  const changes = rows.map((r) => ({
    id: String(r._id),
    kind: r.kind,
    by: person(r.by),
    at: r.createdAt.toISOString(),
    changes: r.changes,
  }));
  if (can(role, 'billable.read')) return changes;
  return changes
    .map((c) => ({ ...c, changes: c.changes.filter(({ field }) => field !== 'billable') }))
    .filter((c) => c.kind !== 'edited' || c.changes.length > 0);
}

// everybody who ever logged time here, the busiest first. people who left stay in it.
export async function getRoomHours(userId: string, roomId: string): Promise<PersonHours[]> {
  await assertCan(userId, roomId, 'room.read');
  const rows = await Session.aggregate<Omit<PersonHours, 'user'> & { _id: Types.ObjectId }>([
    { $match: { roomId: toId(roomId, 'room'), endTime: { $ne: null } } },
    {
      $group: {
        _id: '$userId',
        totalDuration: { $sum: '$duration' },
        sessionCount: { $sum: 1 },
      },
    },
    { $sort: { totalDuration: -1, _id: 1 } },
  ]);
  const person = await loadPeople(rows.map((r) => r._id));
  return rows.map(({ _id, ...hours }) => ({ user: person(_id), ...hours }));
}

// everything the caller tracked in a run of days, rooms they have left included. the entries
// are theirs, what became of the tasks in those rooms is not.
export async function getTimesheet(userId: string, range: DayRange): Promise<TimesheetResponse> {
  const { start, end } = instantsOf(range);
  const sessions = await Session.find({ userId, startTime: { $gte: start, $lt: end } })
    .sort({ startTime: 1, _id: 1 })
    .limit(5000)
    .lean();
  const roomIds = [...new Set(sessions.map((s) => String(s.roomId)))];
  const [rooms, memberships] = await Promise.all([
    Room.find({ _id: { $in: roomIds } }).select('name').lean(),
    Membership.find({ userId, roomId: { $in: roomIds } }).select('roomId role').lean(),
  ]);
  const roleIn = new Map(memberships.map((m) => [String(m.roomId), m.role]));
  const entries = await toPublicSessions(sessions, (s) => {
    const role = roleIn.get(String(s.roomId));
    return !role || can(role, 'billable.read');
  });
  const nameOf = new Map(rooms.map((r) => [String(r._id), r.name]));
  return {
    ...range,
    entries: entries.map((e) => ({
      ...e,
      linkedTask: roleIn.has(e.roomId) ? e.linkedTask : null,
      roomName: nameOf.get(e.roomId) ?? 'deleted room',
      day: dayIn(range.tz, new Date(e.startTime)),
    })),
  };
}

export const weekOf = (monday: string, tz: string): DayRange => ({
  from: monday,
  to: addDays(monday, 6),
  tz,
});
