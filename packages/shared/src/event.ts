import { z } from 'zod';
import { isoDay } from './dates.ts';

export const EVENT_TYPES = ['deadline', 'meeting', 'milestone'] as const;
export const eventTypeSchema = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof eventTypeSchema>;

export const createEventSchema = z.object({
  title: z.string().trim().min(1, 'title is required').max(200, 'title too long'),
  description: z.string().trim().max(2000, 'description too long').optional(),
  type: eventTypeSchema,
  date: isoDay,
});

export const listEventsQuerySchema = z.object({
  from: isoDay.optional(),
  to: isoDay.optional(),
  type: eventTypeSchema.optional(),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
