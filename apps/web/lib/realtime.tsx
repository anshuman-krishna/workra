'use client';

import { useQueryClient } from '@tanstack/react-query';
import type { ClientToServerEvents, ServerToClientEvents } from '@workra/shared';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { refresh } from './api';
import { useAuth } from './auth';
import { API_ORIGIN } from './origin';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const SocketContext = createContext<Client | null>(null);

const makeSocket = (): Client =>
  io(API_ORIGIN || window.location.origin, {
    autoConnect: false,
    auth: (give) => give({ token: useAuth.getState().token }),
  });

const LONGEST_WAIT = 30_000;

// one connection per tab. pushes only say what changed, the queries fetch it again.
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queries = useQueryClient();
  const [socket] = useState(makeSocket);

  useEffect(() => {
    let connectedBefore = false;
    let wait = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    // the server hangs up when the access token runs out, and turns away stale ones. either
    // way the answer is a new token, then dialling again, slower each time it fails.
    const redial = () => {
      clearTimeout(retry);
      retry = setTimeout(() => {
        refresh().then((ok) => ok && socket.connect(), redial);
      }, wait);
      wait = Math.min(LONGEST_WAIT, wait * 2 || 1000);
    };

    socket.on('connect', () => {
      wait = 0;
      // whatever changed while we were away went unheard.
      if (connectedBefore) void queries.invalidateQueries();
      connectedBefore = true;
    });
    socket.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') redial();
    });
    socket.on('connect_error', () => {
      // an active socket is already retrying on its own.
      if (!socket.active) redial();
    });
    socket.on('user:changed', ({ topic }) => {
      void queries.invalidateQueries({ queryKey: ['me'] });
      // let into a room, taken out of one, or given another role in it.
      if (topic === 'rooms') void queries.invalidateQueries({ queryKey: ['room'] });
    });
    socket.on('room:changed', ({ roomId, topic }) => {
      void queries.invalidateQueries({
        queryKey: topic === 'messages' ? ['room', roomId, 'messages'] : ['room', roomId],
      });
    });
    socket.connect();

    return () => {
      clearTimeout(retry);
      socket.off();
      socket.disconnect();
    };
  }, [socket, queries]);

  return <SocketContext value={socket}>{children}</SocketContext>;
}

export function useRoomUpdates(roomId: string): void {
  const socket = useContext(SocketContext);
  useEffect(() => {
    if (!socket) return;
    const join = () => socket.emit('room:join', roomId);
    if (socket.connected) join();
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
      if (socket.connected) socket.emit('room:leave', roomId);
    };
  }, [socket, roomId]);
}
