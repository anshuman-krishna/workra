import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api, LONG, messageOf } from '../lib/api';

const waits: number[] = [];
beforeEach(() => {
  waits.length = 0;
  // every wait is over at once
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((after) => {
    waits.push(after);
    return AbortSignal.abort(new DOMException('too long', 'TimeoutError'));
  });
  vi.stubGlobal('fetch', (_: unknown, { signal }: RequestInit = {}) =>
    signal?.aborted ? Promise.reject(signal.reason as Error) : Promise.resolve(new Response(null, { status: 204 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('gives up on a server that never answers, and says what happened', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  const err = await api('POST', '/sessions/stop').catch((e: unknown) => e);
  expect(messageOf(err)).toBe('could not reach the server');
  await api('POST', '/drafts', {}, LONG).catch(() => null);
  expect(waits).toEqual([20_000, LONG]);
});

it('gives up sooner without a connection', async () => {
  vi.stubGlobal('navigator', { onLine: false });
  await api('POST', '/sessions/stop').catch(() => null);
  expect(waits).toEqual([3000]);
});

it('lets an upload take as long as it takes', async () => {
  vi.stubGlobal('navigator', { onLine: true });
  await api('POST', '/rooms/1/files', new FormData());
  expect(waits).toEqual([]);
});
