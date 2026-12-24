import {
  currencyDigits,
  toMajor,
  type DayRange,
  type ReportResponse,
  type TimesheetEntry,
} from '@workra/shared';
import { toCsv } from '../utils/csv.js';
import { getTimesheet } from './session.service.js';

function clock(at: string | null, timeZone: string): string {
  if (!at) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' }).format(
    new Date(at),
  );
}

const hours = (ms: number | null) => (ms === null ? '' : (ms / 3_600_000).toFixed(2));
const yesNo = (value: boolean | null) => (value === null ? '' : value ? 'yes' : 'no');

export async function timesheetCsv(userId: string, range: DayRange): Promise<string> {
  const { entries } = await getTimesheet(userId, range);
  return toCsv(
    ['date', 'start', 'end', 'hours', 'room', 'work', 'outcome', 'task', 'billable'],
    entries.map((e: TimesheetEntry) => [
      e.day,
      clock(e.startTime, range.tz),
      clock(e.endTime, range.tz),
      hours(e.duration),
      e.roomName,
      e.intent,
      e.summary,
      e.linkedTask?.title,
      yesNo(e.billable),
    ]),
  );
}

export function reportCsv(report: ReportResponse): string {
  const { billing } = report;
  const money = (minor: number | null) =>
    minor === null || !billing
      ? ''
      : toMajor(minor, billing.currency).toFixed(currencyDigits(billing.currency));
  return toCsv(
    [
      'date', 'start', 'end', 'hours', 'person', 'work', 'outcome', 'task',
      ...(billing ? ['billable', 'rate', 'amount', 'currency'] : []),
    ],
    report.sessions.map((s) => [
      s.day,
      clock(s.startTime, report.range.tz),
      clock(s.endTime, report.range.tz),
      hours(s.duration),
      s.user.displayName,
      s.intent,
      s.summary,
      s.linkedTask?.title,
      ...(billing ? [yesNo(s.billable), money(s.rate), money(s.amount), billing.currency] : []),
    ]),
  );
}
