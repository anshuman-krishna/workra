import { ApiError } from './api';

// asked to slow down, or the proxy found nobody home because the api is restarting.
const PASSING = [429, 502, 503, 504];

// any other refusal won't change its mind. a server that didn't answer at all might.
export const tryAgain = (failures: number, err: Error): boolean =>
  failures < 2 && (!(err instanceof ApiError) || PASSING.includes(err.status));

export const waitBefore = (failures: number, err: Error): number =>
  1000 * ((err instanceof ApiError && err.retryAfter) || 2 ** failures);
