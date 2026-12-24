import { z } from 'zod';
import { dayRange } from './dates.ts';
import type { ReportResponse, SharedReport } from './types.ts';

export const MAX_REPORT_DAYS = 366;

const note = z.string().trim().max(2000);

// with a userId it's about one person's time, everybody's otherwise.
export const reportQuerySchema = dayRange(MAX_REPORT_DAYS).safeExtend({
  userId: z.string().max(64).optional(),
});

// the pdf and the shared link carry the paragraph as the owner left it, not as we wrote it.
export const reportPdfSchema = reportQuerySchema.safeExtend({ note: note.optional() });

export const createShareSchema = reportQuerySchema.safeExtend({
  note: note.optional(),
  includeAmounts: z.boolean().default(false),
  expiresInDays: z.number().int().min(1).max(90).default(30),
});

export type ReportQuery = z.input<typeof reportQuerySchema>;
export type ReportPdfInput = z.input<typeof reportPdfSchema>;
export type CreateShareInput = z.input<typeof createShareSchema>;

// what a client gets to see. the preview, the pdf and the shared link all go through here,
// so they can't disagree.
export function toSharedReport(
  report: ReportResponse,
  options: { note?: string; includeAmounts: boolean },
): SharedReport {
  const billing = options.includeAmounts ? report.billing : null;
  const { narrative, ...summary } = report.summary;
  return {
    roomName: report.room.name,
    preparedBy: report.preparedBy,
    person: report.person?.displayName ?? null,
    range: report.range,
    note: options.note ?? narrative,
    summary,
    sessions: report.sessions.map((s) => ({
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime ?? s.startTime,
      duration: s.duration ?? 0,
      who: s.user.displayName,
      intent: s.intent,
      summary: s.summary,
      task: s.linkedTask?.title ?? null,
      // without amounts there is nothing to explain, and "not billed" would raise a question.
      billable: billing ? s.billable : null,
      rate: billing ? s.rate : null,
      amount: billing ? s.amount : null,
    })),
    completedTasks: report.completedTasks.map((t) => ({
      title: t.title,
      completedAt: t.completedAt ?? report.generatedAt,
    })),
    billing,
    generatedAt: report.generatedAt,
  };
}
