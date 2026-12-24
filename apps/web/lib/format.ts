export { formatDuration } from '@workra/shared';

export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// a calendar day as the wall clock here has it.
export function dayOf(at: Date | string | number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const today = () => dayOf(Date.now());

// days are plain dates with no time zone, so they're formatted as utc on purpose.
const days = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
  return (day: string) => format.format(new Date(day.slice(0, 10)));
};
export const shortDay = days({ day: 'numeric', month: 'short' });
export const weekday = days({ weekday: 'short' });
export const weekdayDay = days({ weekday: 'short', day: 'numeric', month: 'short' });
export const longDay = days({ weekday: 'long', day: 'numeric', month: 'long' });
export const fullDay = days({ day: 'numeric', month: 'short', year: 'numeric' });
export const monthName = days({ month: 'long', year: 'numeric' });
export const shortMonth = days({ month: 'short' });

export function relativeDay(day: string): string {
  const diff = Math.round((Date.parse(day.slice(0, 10)) - Date.parse(today())) / 86_400_000);
  if (diff === 0) return 'today';
  if (diff === 1) return 'tomorrow';
  if (diff === -1) return 'yesterday';
  if (diff < 0) return `${-diff} days ago`;
  return diff < 14 ? `in ${diff} days` : shortDay(day);
}

export function timeOf(at: string | number, timeZone?: string): string {
  return new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone });
}

export function stopwatch(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1000;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
