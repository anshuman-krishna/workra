import { z } from 'zod';
import { isoInstant } from './dates.ts';

export const ACTIVITY_CATEGORIES = ['session', 'task', 'file', 'room', 'chat', 'event'] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const ACTIVITY_CATEGORY = {
  session_started: 'session',
  session_completed: 'session',
  session_added: 'session',
  session_edited: 'session',
  session_deleted: 'session',
  room_created: 'room',
  room_joined: 'room',
  member_removed: 'room',
  member_left: 'room',
  report_shared: 'room',
  task_created: 'task',
  task_updated: 'task',
  task_completed: 'task',
  task_deleted: 'task',
  file_uploaded: 'file',
  file_versioned: 'file',
  file_deleted: 'file',
  message_sent: 'chat',
  event_created: 'event',
  event_deleted: 'event',
} as const satisfies Record<string, ActivityCategory>;

export type ActivityType = keyof typeof ACTIVITY_CATEGORY;
export const ACTIVITY_TYPES = Object.keys(ACTIVITY_CATEGORY) as ActivityType[];

export const listActivityQuerySchema = z.object({
  category: z.enum(ACTIVITY_CATEGORIES).optional(),
  before: isoInstant.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
