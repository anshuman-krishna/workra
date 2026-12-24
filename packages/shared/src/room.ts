import { z } from 'zod';
import { currencySchema } from './money.ts';

const roomName = z.string().trim().min(1, 'room name is required').max(80);

export const createRoomSchema = z.object({ name: roomName });

export const updateRoomSchema = z
  .object({
    name: roomName,
    archived: z.boolean(),
    hourlyRate: z.number().int().min(0).max(100_000_000).nullable(),
    currency: currencySchema,
    taxPercent: z.number().min(0).max(50).nullable(),
    clientDetails: z.string().trim().max(1000).nullable(),
  })
  .partial();

export const memberRoleSchema = z.object({ role: z.enum(['collaborator', 'client']) });

export const INVITE_CODE_LENGTH = 10;
// no 0/O, 1/I/L: these get read out over the phone.
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const createInviteSchema = z.object({
  role: z.enum(['collaborator', 'client']).default('collaborator'),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const joinRoomSchema = z.object({
  code: z
    .string()
    .max(40)
    .transform((v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .refine((v) => v.length === INVITE_CODE_LENGTH, {
      message: `invite codes are ${INVITE_CODE_LENGTH} letters and digits`,
    }),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type UpdateRoomInput = z.infer<typeof updateRoomSchema>;
export type CreateInviteInput = z.infer<typeof createInviteSchema>;
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
