import { describe, expect, it } from 'vitest';
import { dayIn, formatDuration, instantsOf, startOfDay } from '../../src/utils/dates.js';

const iso = (d: Date) => d.toISOString();
const HOUR = 3_600_000;

describe('days in a time zone', () => {
  it('start at local midnight', () => {
    expect(iso(startOfDay('2026-07-01', 'UTC'))).toBe('2026-07-01T00:00:00.000Z');
    expect(iso(startOfDay('2026-07-01', 'Europe/Paris'))).toBe('2026-06-30T22:00:00.000Z');
    expect(iso(startOfDay('2026-07-01', 'America/Los_Angeles'))).toBe('2026-07-01T07:00:00.000Z');
    expect(iso(startOfDay('2026-07-01', 'Asia/Kolkata'))).toBe('2026-06-30T18:30:00.000Z');
    expect(iso(startOfDay('2026-07-01', 'Pacific/Kiritimati'))).toBe('2026-06-30T10:00:00.000Z');
  });

  it('are 23 and 25 hours long when the clocks change', () => {
    const length = (day: string, tz: string) => {
      const { start, end } = instantsOf({ from: day, to: day, tz });
      return (end.getTime() - start.getTime()) / HOUR;
    };
    expect(length('2026-03-29', 'Europe/Paris')).toBe(23);
    expect(length('2026-10-25', 'Europe/Paris')).toBe(25);
    expect(length('2026-03-08', 'America/New_York')).toBe(23);
    expect(length('2026-11-01', 'America/New_York')).toBe(25);
    expect(length('2026-06-15', 'Europe/Paris')).toBe(24);
  });

  it('agree with themselves on every day of the year', () => {
    for (const tz of ['Europe/Paris', 'America/New_York', 'Australia/Lord_Howe', 'Asia/Kolkata']) {
      for (let i = 0; i < 365; i += 1) {
        const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        const start = startOfDay(day, tz);
        expect([tz, dayIn(tz, start)]).toEqual([tz, day]);
        expect([tz, dayIn(tz, new Date(start.getTime() - 1))]).not.toEqual([tz, day]);
      }
    }
  });

  it('put a late evening on the day the clock on the wall says', () => {
    const at = new Date('2026-04-10T23:30:00Z');
    expect(dayIn('UTC', at)).toBe('2026-04-10');
    expect(dayIn('Europe/Paris', at)).toBe('2026-04-11');
    expect(dayIn('America/New_York', at)).toBe('2026-04-10');
  });
});

describe('durations', () => {
  it('read like a person wrote them', () => {
    expect([0, 59, 60, 61, 135].map((m) => formatDuration(m * 60_000))).toEqual([
      '0m', '59m', '1h', '1h 1m', '2h 15m',
    ]);
  });
});
