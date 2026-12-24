import { z } from 'zod';

export const isoDay = z.iso.date();
export const isoInstant = z.iso.datetime({ offset: true });

export const timeZone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'unknown time zone');

const DAY_MS = 86_400_000;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

// weeks start on monday, which is how timesheets are filled in.
export function weekStart(day: string): string {
  return addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
}

// an inclusive run of calendar days as the viewer's clock sees them.
export function dayRange(maxDays: number) {
  return z
    .object({ from: isoDay, to: isoDay, tz: timeZone.default('UTC') })
    .refine((v) => v.from <= v.to, { message: '"from" must be on or before "to"', path: ['to'] })
    .refine((v) => daysBetween(v.from, v.to) <= maxDays, {
      message: `range is limited to ${maxDays} days`,
      path: ['to'],
    });
}

export type DayRange = z.infer<ReturnType<typeof dayRange>>;

// calendar days have no time zone, so they're formatted as utc on purpose.
export function dayFormat(options: Intl.DateTimeFormatOptions): (day: string) => string {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
  return (day) => format.format(new Date(day.slice(0, 10)));
}

export const shortDay = dayFormat({ day: 'numeric', month: 'short' });
export const fullDay = dayFormat({ day: 'numeric', month: 'short', year: 'numeric' });

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 60_000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}
