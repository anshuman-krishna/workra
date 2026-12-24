'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { can, type PublicSession } from '@workra/shared';
import { useSyncExternalStore } from 'react';
import { useAuth } from './auth';
import { meQuery, roomsQuery } from './queries';

let now = Date.now();
const watchers = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | undefined;

function subscribe(watcher: () => void) {
  watchers.add(watcher);
  now = Date.now();
  ticker ??= setInterval(() => {
    now = Date.now();
    watchers.forEach((w) => w());
  }, 1000);
  return () => {
    watchers.delete(watcher);
    if (watchers.size > 0) return;
    clearInterval(ticker);
    ticker = undefined;
  };
}

// one interval for the whole page, however many clocks are on it.
export const useNow = () => useSyncExternalStore(subscribe, () => now, () => now);

// rooms you can put time into.
export function useWorkRooms() {
  const { data } = useQuery(roomsQuery);
  return data?.filter((r) => !r.archived && can(r.role, 'time.track'));
}

// your own finished entries, as long as the room is open and you still work in it.
export function useMayChange() {
  const rooms = useWorkRooms();
  return (entry: PublicSession) =>
    entry.endTime !== null && Boolean(rooms?.some((r) => r.id === entry.roomId));
}

// the menu. undefined until it's known whether you keep time: someone who is only a client has
// no use for a timesheet, and shouldn't see it flash past.
export function usePages(): string[] | undefined {
  const admin = useAuth((s) => s.user?.role === 'admin');
  const { data, isError } = useQuery(meQuery);
  if (!data && !isError) return undefined;
  return [
    'today',
    ...(data?.keepsTime === false ? [] : ['timesheet', 'calendar']),
    'rooms',
    ...(admin ? ['admin'] : []),
  ];
}

export function useRefetchAll() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
