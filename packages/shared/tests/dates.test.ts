import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayRange,
  daysBetween,
  formatDuration,
  joinRoomSchema,
  timeZone,
  weekStart,
} from '../src/index.ts';

describe('calendar days', () => {
  it('counts both ends of a range', () => {
    expect(daysBetween('2026-04-01', '2026-04-30')).toBe(30);
    expect(daysBetween('2026-04-01', '2026-04-01')).toBe(1);
  });

  it('starts weeks on monday, sundays included', () => {
    expect(weekStart('2026-12-24')).toBe('2026-12-21');
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
    expect(weekStart('2026-12-27')).toBe('2026-12-21');
  });

  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('refuses backwards, oversized and impossible ranges', () => {
    const range = dayRange(31);
    expect(range.safeParse({ from: '2026-04-02', to: '2026-04-01' }).success).toBe(false);
    expect(range.safeParse({ from: '2026-01-01', to: '2026-04-01' }).success).toBe(false);
    expect(range.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success).toBe(false);
    expect(range.parse({ from: '2026-04-01', to: '2026-04-30' }).tz).toBe('UTC');
  });

  it('only accepts real time zones', () => {
    expect(timeZone.safeParse('Europe/Paris').success).toBe(true);
    expect(timeZone.safeParse('Mars/Olympus').success).toBe(false);
  });
});

describe('invite codes', () => {
  it('ignores case, spaces and dashes', () => {
    expect(joinRoomSchema.parse({ code: 'abcde-23456' }).code).toBe('ABCDE23456');
    expect(joinRoomSchema.parse({ code: ' ABCDE 23456 ' }).code).toBe('ABCDE23456');
  });

  it('refuses the old six character codes', () => {
    expect(joinRoomSchema.safeParse({ code: 'ABC234' }).success).toBe(false);
  });
});

describe('durations', () => {
  it('read like a person wrote them', () => {
    expect([0, 59, 60, 61, 135].map((m) => formatDuration(m * 60_000))).toEqual([
      '0m', '59m', '1h', '1h 1m', '2h 15m',
    ]);
  });
});
