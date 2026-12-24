import type { Types } from 'mongoose';
import {
  ACTIVITY_CATEGORY,
  ACTIVITY_TYPES,
  type ActivityCategory,
  type ActivityType,
  type ListActivityQuery,
  type PublicActivity,
} from '@workra/shared';
import { ActivityLog, type IActivityLog } from '../models/activity-log.model.js';
import { formatDuration } from '../utils/dates.js';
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

// callers don't wait for this and must not fail because of it.
export async function record(input: RecordInput): Promise<void> {
  try {
    await ActivityLog.create(input);
  } catch (err) {
    logger.warn({ err, type: input.type }, 'could not write to the activity log');
  }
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
    m.intent ?? m.title ?? m.name ?? m.range,
    typeof m.duration === 'number' ? formatDuration(m.duration) : null,
    typeof m.version === 'number' ? `version ${m.version}` : null,
  ].filter((part) => typeof part === 'string' && part !== '');
  return {
    title: typeof m.eventType === 'string' ? `${VERBS[type]} a ${m.eventType}` : VERBS[type],
    subtitle: detail.join(', ') || null,
  };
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
