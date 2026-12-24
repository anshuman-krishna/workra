import { addDays, weekStart } from '@workra/shared';

// five steps, measured against the busiest day on screen.
export function heatLevel(ms: number, most: number): 0 | 1 | 2 | 3 | 4 {
  if (ms <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((ms / most) * 4))) as 1 | 2 | 3 | 4;
}

export const HEAT = ['bg-heat-0', 'bg-heat-1', 'bg-heat-2', 'bg-heat-3', 'bg-heat-4'] as const;

// whole weeks, monday first, covering the month a day is in.
export function monthWeeks(month: string): string[][] {
  const first = `${month.slice(0, 7)}-01`;
  const next = nextMonth(first);
  const weeks: string[][] = [];
  for (let monday = weekStart(first); monday < next; monday = addDays(monday, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)));
  }
  return weeks;
}

export const nextMonth = (day: string) => `${addDays(`${day.slice(0, 7)}-28`, 4).slice(0, 7)}-01`;
export const previousMonth = (day: string) =>
  `${addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 7)}-01`;
export const monthEnd = (day: string) => addDays(nextMonth(day), -1);
