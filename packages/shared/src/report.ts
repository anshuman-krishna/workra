import { z } from 'zod';
import { dayRange } from './dates.ts';

export const MAX_REPORT_DAYS = 366;

const range = dayRange(MAX_REPORT_DAYS);
const note = z.string().trim().max(2000);

export const reportQuerySchema = range.safeExtend({ userId: z.string().max(64).optional() });

// the pdf and the shared link carry the paragraph as the owner left it, not as we wrote it.
export const reportPdfSchema = reportQuerySchema.safeExtend({ note: note.optional() });

export const createShareSchema = range.safeExtend({
  note: note.optional(),
  includeAmounts: z.boolean().default(false),
  expiresInDays: z.number().int().min(1).max(90).default(30),
});

export type ReportQuery = z.input<typeof reportQuerySchema>;
export type ReportPdfInput = z.input<typeof reportPdfSchema>;
export type CreateShareInput = z.input<typeof createShareSchema>;
