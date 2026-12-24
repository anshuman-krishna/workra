import { z } from 'zod';
import { isoInstant } from './dates.ts';

export const createMessageSchema = z.object({
  content: z.string().trim().min(1, 'message cannot be empty').max(4000, 'message too long'),
  attachmentFileIds: z.array(z.string().max(64)).max(10).default([]),
});

export const listMessagesQuerySchema = z.object({
  before: isoInstant.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type CreateMessageInput = z.input<typeof createMessageSchema>;
export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;
