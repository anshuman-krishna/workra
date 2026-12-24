'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { can } from '@workra/shared';
import { useSyncExternalStore } from 'react';
import { roomsQuery } from './queries';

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

export function useRefetchAll() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
