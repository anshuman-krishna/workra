import { addDays } from '@workra/shared';
import { describe, expect, it } from 'vitest';
import { heatLevel, monthEnd, monthWeeks, nextMonth, previousMonth } from '../lib/heat';

describe('months', () => {
  it.each([
    ['2026-12-24', '2026-11-01', '2026-12-31', '2027-01-01'],
    ['2027-01-01', '2026-12-01', '2027-01-31', '2027-02-01'],
    ['2026-02-28', '2026-01-01', '2026-02-28', '2026-03-01'],
    ['2028-02-01', '2028-01-01', '2028-02-29', '2028-03-01'],
    ['2028-02-29', '2028-01-01', '2028-02-29', '2028-03-01'],
    ['2028-03-31', '2028-02-01', '2028-03-31', '2028-04-01'],
  ])('around %s', (day, before, end, after) => {
    expect([previousMonth(day), monthEnd(day), nextMonth(day)]).toEqual([before, end, after]);
  });

  it('are laid out in whole weeks from monday', () => {
    const weeks = monthWeeks('2028-02-14');
    expect(weeks).toHaveLength(5);
    expect(weeks[0][0]).toBe('2028-01-31');
    expect(weeks[4]).toContain('2028-02-29');
    expect(weeks[4][6]).toBe('2028-03-05');
  });

  it('take four weeks when february fits exactly, and six at most', () => {
    expect(monthWeeks('2027-02-01').flat()).toEqual(
      Array.from({ length: 28 }, (_, i) => addDays('2027-02-01', i)),
    );
    // the first is a sunday.
    expect(monthWeeks('2026-03-01')).toHaveLength(6);
  });

  it('hold every one of their days once, for ten years', () => {
    for (let month = '2024-01-01'; month < '2034-01-01'; month = nextMonth(month)) {
      const days = monthWeeks(month).flat();
      const own = days.filter((d) => d.startsWith(month.slice(0, 7)));
      expect(own.at(0)).toBe(month);
      expect(own.at(-1)).toBe(monthEnd(month));
      expect(new Set(days).size).toBe(days.length);
      expect(days.length % 7).toBe(0);
      expect(new Date(days[0]).getUTCDay()).toBe(1);
    }
  });
});

describe('how dark a day is', () => {
  const hour = 3_600_000;

  it('is nothing for a day with nothing, even when all of them are empty', () => {
    expect(heatLevel(0, 8 * hour)).toBe(0);
    expect(heatLevel(0, 0)).toBe(0);
  });

  it('goes in four steps up to the busiest day', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((h) => heatLevel(h * hour, 8 * hour))).toEqual([
      1, 1, 2, 2, 3, 3, 4, 4,
    ]);
  });

  it('shows a minute next to a long day', () => {
    expect(heatLevel(60_000, 14 * hour)).toBe(1);
  });
});
