import { dayFormat, formatDuration, shortDay } from '@workra/shared';

export { formatDuration, fullDay, shortDay } from '@workra/shared';

export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// a calendar day as the wall clock here has it.
export function dayOf(at: Date | string | number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const today = () => dayOf(Date.now());

export const weekday = dayFormat({ weekday: 'short' });
export const longDay = dayFormat({ weekday: 'long', day: 'numeric', month: 'long' });
export const monthName = dayFormat({ month: 'long', year: 'numeric' });
export const longMonth = dayFormat({ month: 'long' });
export const shortMonth = dayFormat({ month: 'short' });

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

export const howLong = (ms: number) => (ms < 60_000 ? 'less than a minute' : formatDuration(ms));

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
  // a little under the round numbers, so nothing comes out as "1000 kB" or "10.0 MB".
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${value < 9.95 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
