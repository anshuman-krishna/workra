import { Types } from 'mongoose';
import {
  ACTIVITY_CATEGORY,
  ACTIVITY_TYPES,
  formatDuration,
  fullDay,
  type ActivityCategory,
  type ActivityType,
  type ListActivityQuery,
  type NewsItem,
  type PublicActivity,
} from '@workra/shared';
import { ActivityLog, type IActivityLog } from '../models/activity-log.model.js';
import { Message } from '../models/message.model.js';
import { logger } from '../utils/logger.js';
import { assertCan } from './access.js';
import { loadPeople } from './people.js';

interface RecordInput {
  userId: string;
  roomId: string | Types.ObjectId;
  type: ActivityType;
  entityId?: string | Types.ObjectId;
  metadata?: Record<string, unknown>;
}

async function write(input: RecordInput): Promise<void> {
  try {
    await ActivityLog.create(input);
  } catch (err) {
    logger.warn({ err, type: input.type }, 'could not write to the activity log');
  }
}

const underWay = new Set<Promise<void>>();

// callers don't wait for this and must not fail because of it.
export function record(input: RecordInput): Promise<void> {
  const writing: Promise<void> = write(input).finally(() => underWay.delete(writing));
  underWay.add(writing);
  return writing;
}

// the server waits for this before it closes the database.
export async function settled(): Promise<void> {
  await Promise.all(underWay);
}

const VERBS: Record<ActivityType, string> = {
  session_started: 'started a session',
  session_completed: 'finished a session',
  session_added: 'added time by hand',
  session_edited: 'edited an entry',
  session_deleted: 'deleted an entry',
  room_created: 'created the room',
  room_joined: 'joined the room',
  member_removed: 'removed a member',
  member_left: 'left the room',
  report_shared: 'shared a report',
  task_created: 'created a task',
  task_updated: 'updated a task',
  task_completed: 'completed a task',
  task_deleted: 'deleted a task',
  file_uploaded: 'uploaded a file',
  file_versioned: 'uploaded a new version',
  file_deleted: 'deleted a file',
  message_sent: 'sent a message',
  event_created: 'scheduled',
  event_deleted: 'removed',
};

function describe({ type, metadata: m = {} }: IActivityLog): Pick<
  PublicActivity,
  'title' | 'subtitle'
> {
  const detail = [
    m.intent ?? m.title ?? m.name,
    typeof m.from === 'string' && typeof m.to === 'string'
      ? `${fullDay(m.from)} to ${fullDay(m.to)}`
      : null,
    // the space must not break: "1h" and "14m" on two lines read as two things.
    typeof m.duration === 'number' ? formatDuration(m.duration).replace(' ', '\u00a0') : null,
    typeof m.version === 'number' ? `version ${m.version}` : null,
  ].filter((part) => typeof part === 'string' && part !== '');
  return {
    title: typeof m.eventType === 'string' ? `${VERBS[type]} a ${m.eventType}` : VERBS[type],
    subtitle: detail.join(', ') || null,
  };
}

async function toPublicActivity(logs: IActivityLog[]): Promise<PublicActivity[]> {
  const person = await loadPeople(logs.map((log) => log.userId));
  return logs.map((log) => ({
    id: String(log._id),
    type: log.type,
    category: ACTIVITY_CATEGORY[log.type],
    ...describe(log),
    user: person(log.userId),
    createdAt: log.createdAt.toISOString(),
  }));
}

const typesIn = (category: ActivityCategory) =>
  ACTIVITY_TYPES.filter((type) => ACTIVITY_CATEGORY[type] === category);

export async function listRoomActivity(
  userId: string,
  roomId: string,
  query: ListActivityQuery,
): Promise<PublicActivity[]> {
  await assertCan(userId, roomId, 'room.read');
  const logs = await ActivityLog.find({
    roomId,
    // chat has its own tab, so it only shows up here when asked for.
    type: query.category ? { $in: typesIn(query.category) } : { $nin: typesIn('chat') },
    ...(query.before ? { createdAt: { $lt: new Date(query.before) } } : {}),
  })
    .sort({ createdAt: -1, _id: 1 })
    .limit(query.limit)
    .lean();
  return toPublicActivity(logs);
}

// the rest is bookkeeping, and stays in the room.
const NEWS: ActivityType[] = [
  'session_completed',
  'session_added',
  'room_joined',
  'member_left',
  'task_created',
  'task_completed',
  'file_uploaded',
  'file_versioned',
  'event_created',
  'event_deleted',
];

// what other people did in these rooms, for the start page. of the chat only the last word
// in each room, and only if it wasn't yours.
export async function news(
  userId: string,
  rooms: Map<string, string>,
  since: Date,
  limit: number,
): Promise<NewsItem[]> {
  const me = new Types.ObjectId(userId);
  const where = {
    roomId: { $in: [...rooms.keys()].map((id) => new Types.ObjectId(id)) },
    createdAt: { $gte: since },
  };
  const [logs, lastWords] = await Promise.all([
    ActivityLog.find({ ...where, userId: { $ne: me }, type: { $in: NEWS } })
      .sort({ createdAt: -1, _id: 1 })
      .limit(limit)
      .lean(),
    Message.aggregate<IActivityLog>([
      { $match: { ...where, deletedAt: null } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$roomId', last: { $first: '$$ROOT' } } },
      { $match: { 'last.senderId': { $ne: me } } },
      {
        $project: {
          _id: '$last._id',
          roomId: '$_id',
          userId: '$last.senderId',
          type: { $literal: 'message_sent' },
          metadata: { title: { $substrCP: ['$last.content', 0, 140] } },
          createdAt: '$last.createdAt',
        },
      },
    ]),
  ]);
  const newest = [...logs, ...lastWords]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
  const items = await toPublicActivity(newest);
  return items.map((item, i) => {
    const roomId = String(newest[i].roomId);
    return { ...item, roomId, roomName: rooms.get(roomId) ?? '' };
  });
}
