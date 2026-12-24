'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PublicSession } from '@workra/shared';
import { useSyncExternalStore } from 'react';
import { useAuth } from './auth';
import { mayChange, menuFor, workRooms } from './may';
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

export function useWorkRooms() {
  const { data } = useQuery(roomsQuery);
  return data && workRooms(data);
}

export function useMayChange() {
  const { data: rooms = [] } = useQuery(roomsQuery);
  return (entry: PublicSession) => mayChange(entry, rooms);
}

// undefined until it's known whether you keep time, so a client doesn't see a timesheet
// flash past.
export function usePages(): string[] | undefined {
  const admin = useAuth((s) => s.user?.role === 'admin');
  const { data, isError } = useQuery(meQuery);
  return data || isError ? menuFor({ admin, keepsTime: data?.keepsTime ?? true }) : undefined;
}

export function useRefetchAll() {
  const client = useQueryClient();
  return () => client.invalidateQueries();
}
