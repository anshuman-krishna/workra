import { expect, it } from 'vitest';
import { ApiError } from '../lib/api';
import { tryAgain, waitBefore } from '../lib/patience';

const refused = (status: number, retryAfter?: number) =>
  new ApiError(status, 'code', 'message', retryAfter);

it('takes no for an answer', () => {
  for (const status of [400, 401, 403, 404, 409, 500]) expect(tryAgain(0, refused(status))).toBe(false);
});

it('asks twice more when nobody answered or the api was busy', () => {
  for (const err of [new TypeError('failed to fetch'), refused(429, 30), refused(502)]) {
    expect([0, 1, 2].map((failures) => tryAgain(failures, err))).toEqual([true, true, false]);
  }
});

it('waits as long as it was asked to, and a little longer each time otherwise', () => {
  expect(waitBefore(0, refused(429, 42))).toBe(42_000);
  expect([0, 1].map((failures) => waitBefore(failures, new TypeError('offline')))).toEqual([1000, 2000]);
});
