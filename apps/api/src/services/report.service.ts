import { Types } from 'mongoose';
import {
  can,
  daysBetween,
  lineAmount,
  taxOn,
  type ReportBilling,
  type ReportDailyEntry,
  type ReportQuery,
  type ReportResponse,
  type ReportSession,
  type ReportTopTask,
  type SharedReport,
} from '@workra/shared';
import type { IRoom } from '../models/room.model.js';
import { Session, type ISession } from '../models/session.model.js';
import { Task } from '../models/task.model.js';
import { User } from '../models/user.model.js';
import { badRequest } from '../utils/errors.js';
import { dayIn, formatDuration, instantsOf } from '../utils/dates.js';
import { assertCan, toId } from './access.js';
import { listEvents } from './event.service.js';
import { loadPeople } from './people.js';
import { loadRoom } from './room.service.js';
import { toPublicSessions } from './session.service.js';
import { toPublicTasks } from './task.service.js';

const MAX_SESSIONS = 5000;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function narrate(summary: Omit<ReportResponse['summary'], 'narrative'>, days: number): string {
  const { sessionCount, totalDuration, activeDays, taskCompletedCount } = summary;
  if (sessionCount === 0 && taskCompletedCount === 0) return 'no tracked work in this period.';
  const parts = [];
  if (sessionCount > 0) {
    parts.push(
      `${formatDuration(totalDuration)} over ${count(sessionCount, 'session')} on ${activeDays} of ${count(days, 'day')}.`,
    );
  }
  if (taskCompletedCount > 0) parts.push(`${count(taskCompletedCount, 'task')} finished.`);
  return parts.join(' ');
}

function bill(room: IRoom, sender: string | null, rows: ISession[]) {
  const lines = rows.map((s) => {
    const rate = s.rate ?? room.hourlyRate ?? null;
    const billable = (s.billable ?? true) && rate !== null;
    return { rate, amount: billable ? lineAmount(s.duration ?? 0, rate) : null, billable };
  });
  const subtotal = lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);
  const tax = room.taxPercent ? taxOn(subtotal, room.taxPercent) : 0;
  const billing: ReportBilling = {
    currency: room.currency ?? 'EUR',
    billableDuration: rows.reduce((sum, s, i) => sum + (lines[i].billable ? (s.duration ?? 0) : 0), 0),
    subtotal,
    taxPercent: room.taxPercent ?? null,
    tax,
    total: subtotal + tax,
    clientDetails: room.clientDetails ?? null,
    senderDetails: sender,
  };
  return { lines, billing };
}

function rollUpDays(
  sessions: Array<{ day: string; duration: number | null }>,
  completedDays: string[],
): ReportDailyEntry[] {
  const days = new Map<string, ReportDailyEntry>();
  const row = (date: string) => {
    let entry = days.get(date);
    if (!entry) {
      entry = { date, totalDuration: 0, sessionCount: 0, completedTaskCount: 0 };
      days.set(date, entry);
    }
    return entry;
  };
  for (const s of sessions) {
    const entry = row(s.day);
    entry.totalDuration += s.duration ?? 0;
    entry.sessionCount += 1;
  }
  for (const day of completedDays) row(day).completedTaskCount += 1;
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function rollUpTasks(sessions: ReportSession[]): ReportTopTask[] {
  const tasks = new Map<string, ReportTopTask>();
  for (const { linkedTask, duration } of sessions) {
    if (!linkedTask) continue;
    const { id: taskId, title, status } = linkedTask;
    const entry = tasks.get(taskId) ?? { taskId, title, status, totalDuration: 0, sessionCount: 0 };
    entry.totalDuration += duration ?? 0;
    entry.sessionCount += 1;
    tasks.set(taskId, entry);
  }
  return [...tasks.values()].sort((a, b) => b.totalDuration - a.totalDuration).slice(0, 8);
}

export async function generateRoomReport(
  viewerId: string,
  roomId: string,
  input: ReportQuery,
): Promise<ReportResponse> {
  const role = await assertCan(viewerId, roomId, 'room.read');
  const range = { from: input.from, to: input.to, tz: input.tz ?? 'UTC' };
  const { start, end } = instantsOf(range);
  const scopeId = input.userId ? toId(input.userId, 'member') : null;
  const id = new Types.ObjectId(roomId);

  const [room, rows, completed, events, viewer, person] = await Promise.all([
    loadRoom(id),
    Session.find({
      roomId: id,
      endTime: { $ne: null },
      startTime: { $gte: start, $lt: end },
      ...(scopeId ? { userId: scopeId } : {}),
    })
      .sort({ startTime: 1, _id: 1 })
      .limit(MAX_SESSIONS + 1)
      .lean(),
    Task.find({
      roomId: id,
      status: 'done',
      completedAt: { $gte: start, $lt: end },
      ...(scopeId ? { assignedTo: scopeId } : {}),
    })
      .sort({ completedAt: 1 })
      .limit(1000)
      .lean(),
    listEvents(viewerId, roomId, { from: range.from, to: range.to }),
    User.findById(viewerId).select('name billingDetails').lean(),
    loadPeople([scopeId]),
  ]);
  if (rows.length > MAX_SESSIONS) {
    throw badRequest(`more than ${MAX_SESSIONS} sessions in this period, pick a shorter one`);
  }

  const priced = can(role, 'money.read')
    ? bill(room, viewer?.billingDetails ?? null, rows)
    : null;
  const hasRate = priced?.lines.some((line) => line.rate !== null) || room.hourlyRate != null;
  const sessions: ReportSession[] = (await toPublicSessions(rows)).map((s, i) => ({
    ...s,
    day: dayIn(range.tz, rows[i].startTime),
    rate: priced?.lines[i].rate ?? null,
    amount: priced?.lines[i].amount ?? null,
  }));

  const daily = rollUpDays(
    sessions,
    completed.flatMap((t) => (t.completedAt ? [dayIn(range.tz, t.completedAt)] : [])),
  );
  const days = daysBetween(range.from, range.to);
  const summary = {
    totalDuration: sessions.reduce((sum, s) => sum + (s.duration ?? 0), 0),
    sessionCount: sessions.length,
    taskCompletedCount: completed.length,
    activeDays: new Set(sessions.map((s) => s.day)).size,
  };

  return {
    room: { id: String(room._id), name: room.name },
    range: { ...range, days },
    scope: { user: scopeId ? person(scopeId) : null },
    preparedBy: viewer?.name ?? '',
    summary: { ...summary, narrative: narrate(summary, days) },
    daily,
    topTasks: rollUpTasks(sessions),
    sessions,
    completedTasks: await toPublicTasks(completed),
    events,
    billing: priced && hasRate ? priced.billing : null,
    generatedAt: new Date().toISOString(),
  };
}

export function toSharedReport(
  report: ReportResponse,
  options: { note?: string; includeAmounts: boolean },
): SharedReport {
  const billing = options.includeAmounts ? report.billing : null;
  const { narrative, ...summary } = report.summary;
  return {
    roomName: report.room.name,
    preparedBy: report.preparedBy,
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
