import type { DayRange } from '@workra/shared';

const dayFormats = new Map<string, Intl.DateTimeFormat>();
const clockFormats = new Map<string, Intl.DateTimeFormat>();

function cached(
  cache: Map<string, Intl.DateTimeFormat>,
  tz: string,
  make: () => Intl.DateTimeFormat,
): Intl.DateTimeFormat {
  let format = cache.get(tz);
  if (!format) cache.set(tz, (format = make()));
  return format;
}

// yyyy-mm-dd for an instant, as a wall calendar in `tz` would have it.
export function dayIn(tz: string, at: Date): string {
  return cached(dayFormats, tz, () => new Intl.DateTimeFormat('en-CA', { timeZone: tz })).format(at);
}

function offsetMs(tz: string, at: number): number {
  const format = cached(
    clockFormats,
    tz,
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      }),
  );
  const part = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, Number(p.value)]));
  const wall = Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
  return wall - Math.floor(at / 1000) * 1000;
}

// the instant a day begins in `tz`. the offset is looked up twice because the first guess
// can land on the wrong side of a clock change.
export function startOfDay(day: string, tz: string): Date {
  const wall = Date.parse(`${day}T00:00:00Z`);
  const guess = wall - offsetMs(tz, wall);
  return new Date(wall - offsetMs(tz, guess));
}

// half-open: `end` is the first instant of the day after `to`.
export function instantsOf(range: DayRange): { start: Date; end: Date } {
  const next = new Date(Date.parse(range.to) + 86_400_000).toISOString().slice(0, 10);
  return { start: startOfDay(range.from, range.tz), end: startOfDay(next, range.tz) };
}

export function formatDuration(ms: number): string {
  const total = Math.round(ms / 60_000);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}m`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}
