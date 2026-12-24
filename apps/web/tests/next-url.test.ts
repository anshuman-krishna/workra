import { describe, expect, it } from 'vitest';
import { safeNext } from '../lib/next-url';

const HERE = 'https://workra.example';
const next = (value: string | null) => safeNext(value, HERE);

describe('where signing in leads', () => {
  it.each([
    ['/rooms/65f0/time', '/rooms/65f0/time'],
    ['/timesheet?week=2026-12-21', '/timesheet?week=2026-12-21'],
    ['rooms', '/rooms'],
    [`${HERE}/account`, '/account'],
    // an escaped backslash stays a character in a path.
    ['/%5Cevil.example', '/%5Cevil.example'],
    // and a scheme without slashes is relative when it's the one we're on.
    ['https:evil.example', '/evil.example'],
  ])('%s is on this site', (asked, path) => {
    expect(next(asked)).toBe(path);
  });

  it.each([
    '//evil.example',
    '/\\evil.example',
    '\\\\evil.example',
    '/.//evil.example',
    '/..//evil.example',
    '/\t/evil.example',
    ' //evil.example',
    `${HERE}//evil.example`,
    'https://evil.example/today',
    'http:evil.example',
    `${HERE}.evil.example/today`,
    `${HERE}@evil.example/today`,
    'http://workra.example/today',
    'javascript:alert(1)',
    'data:text/html,hello',
    'http://[',
  ])('%s is not, and leads to today', (asked) => {
    expect(next(asked)).toBe('/today');
  });

  it('is today when nothing was asked for', () => {
    expect(next(null)).toBe('/today');
    expect(next('')).toBe('/today');
  });

  // whatever comes out is given to the router, which would resolve it once more.
  it('stays on this site when it is resolved again', () => {
    for (const asked of ['/a//b', '/./x', '/%2F/evil.example', '?next=//evil.example', '#//x']) {
      expect(new URL(next(asked), HERE).origin).toBe(HERE);
    }
  });
});
