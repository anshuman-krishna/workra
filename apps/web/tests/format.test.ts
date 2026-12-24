import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayOf, fileSize, longDay, plural, relativeDay, stopwatch, timeOf, today } from '../lib/format';

const home = process.env.TZ;
// node reads the zone again when it changes, so a test can travel.
const inZone = (zone: string) => {
  process.env.TZ = zone;
};
afterEach(() => {
  if (home === undefined) delete process.env.TZ;
  else process.env.TZ = home;
  vi.useRealTimers();
});

describe('the calendar day of a moment', () => {
  it.each([
    ['Europe/Lisbon', '2026-12-24T23:59:59.999Z', '2026-12-24'],
    ['Europe/Lisbon', '2026-12-25T00:00:00Z', '2026-12-25'],
    // summer time is an hour ahead.
    ['Europe/Lisbon', '2026-07-01T23:00:00Z', '2026-07-02'],
    ['Pacific/Auckland', '2026-12-31T11:00:00Z', '2027-01-01'],
    ['America/Los_Angeles', '2027-01-01T07:59:00Z', '2026-12-31'],
    ['Asia/Kathmandu', '2026-02-28T18:15:00Z', '2026-03-01'],
  ])('in %s, %s is %s', (zone, at, day) => {
    inZone(zone);
    expect(dayOf(at)).toBe(day);
    expect(dayOf(Date.parse(at))).toBe(day);
  });

  it('survives the clocks going forward', () => {
    inZone('Europe/Lisbon');
    expect(timeOf('2026-03-29T00:59:00Z')).toBe('00:59');
    expect(timeOf('2026-03-29T01:00:00Z')).toBe('02:00');
    expect(dayOf('2026-03-29T00:59:00Z')).toBe('2026-03-29');
    expect(dayOf('2026-03-29T22:59:00Z')).toBe('2026-03-29');
    expect(dayOf('2026-03-29T23:00:00Z')).toBe('2026-03-30');
  });

  it('and going back, when one hour happens twice', () => {
    inZone('Europe/Lisbon');
    expect(['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z'].map((at) => timeOf(at))).toEqual([
      '01:30',
      '01:30',
    ]);
    expect(dayOf('2026-10-24T23:00:00Z')).toBe('2026-10-25');
    expect(dayOf('2026-10-25T23:59:00Z')).toBe('2026-10-25');
  });
});

describe('how far off a day is', () => {
  const on = (zone: string, at: string) => {
    inZone(zone);
    vi.useFakeTimers({ now: Date.parse(at) });
  };

  it('is counted in days, not in hours', () => {
    // half past eleven in the evening before a day of 25 hours.
    on('Europe/Lisbon', '2026-10-24T22:30:00Z');
    expect(today()).toBe('2026-10-24');
    const days = ['2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26'];
    expect(days.map(relativeDay)).toEqual(['yesterday', 'today', 'tomorrow', 'in 2 days']);
  });

  it('takes a full timestamp for the day it names', () => {
    on('America/Los_Angeles', '2026-12-24T20:00:00Z');
    // due dates are stored as midnight utc, which is still the day before over there.
    expect(relativeDay('2026-12-25T00:00:00.000Z')).toBe('tomorrow');
  });

  it('turns into a date two weeks out', () => {
    on('UTC', '2026-12-24T12:00:00Z');
    expect(relativeDay('2027-01-06')).toBe('in 13 days');
    expect(relativeDay('2027-01-07')).toBe('7 Jan');
    expect(relativeDay('2026-12-01')).toBe('23 days ago');
  });
});

describe('the rest', () => {
  it('writes times for the zone of a report, wherever it is read', () => {
    inZone('Pacific/Auckland');
    expect(timeOf('2026-12-24T09:05:00Z', 'Europe/Paris')).toBe('10:05');
  });

  it('names the same day everywhere', () => {
    inZone('America/Los_Angeles');
    expect(longDay('2026-12-24')).toBe('Thursday 24 December');
  });

  it('counts a clock past a day, and never below nothing', () => {
    expect([0, 59_999, 3_600_000, 90_061_000, -5].map(stopwatch)).toEqual([
      '0:00:00',
      '0:00:59',
      '1:00:00',
      '25:01:01',
      '0:00:00',
    ]);
  });

  it('writes sizes with a unit that fits', () => {
    expect([0, 999, 1000, 9_999, 999_999, 1_500_000, 26_214_400, 1_073_741_824].map(fileSize)).toEqual([
      '0 B',
      '999 B',
      '1.0 kB',
      '10 kB',
      '1.0 MB',
      '1.5 MB',
      '26 MB',
      '1.1 GB',
    ]);
  });

  it('knows one from many', () => {
    expect([0, 1, 2].map((n) => plural(n, 'task'))).toEqual(['0 tasks', '1 task', '2 tasks']);
  });
});
