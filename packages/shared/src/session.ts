import { z } from 'zod';
import { isoInstant } from './dates.ts';

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'invalid id');
const intent = z.string().trim().min(1, 'say what this time is for').max(200, 'intent too long');
const summary = z.string().trim().max(1000, 'summary too long');

export const MAX_ENTRY_MS = 24 * 3_600_000;

export const startSessionSchema = z.object({
  roomId: objectId,
  intent,
  linkedTaskId: objectId.nullable().optional(),
  billable: z.boolean().optional(),
});

export const stopSessionSchema = z.object({
  summary: summary.optional(),
  // for the timer you forgot about: when the work really ended.
  endTime: isoInstant.optional(),
});

export const createEntrySchema = z.object({
  roomId: objectId,
  intent,
  summary: summary.nullable().optional(),
  linkedTaskId: objectId.nullable().optional(),
  billable: z.boolean().optional(),
  startTime: isoInstant,
  endTime: isoInstant,
});

export const updateEntrySchema = z
  .object({
    intent,
    summary: summary.nullable(),
    linkedTaskId: objectId.nullable(),
    billable: z.boolean(),
    startTime: isoInstant,
    endTime: isoInstant,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'nothing to change' });

export const listSessionsQuerySchema = z.object({
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  userId: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export type StartSessionInput = z.infer<typeof startSessionSchema>;
export type StopSessionInput = z.infer<typeof stopSessionSchema>;
export type CreateEntryInput = z.infer<typeof createEntrySchema>;
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;
export type ListSessionsQuery = z.infer<typeof listSessionsQuerySchema>;
