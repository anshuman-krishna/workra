'use client';

import { can, type Permission, type PublicRoom } from '@workra/shared';
import { createContext, useContext } from 'react';

export const RoomContext = createContext<PublicRoom | null>(null);

export function useRoom() {
  const room = useContext(RoomContext);
  if (!room) throw new Error('useRoom outside a room');
  return {
    room,
    may: (permission: Permission) => can(room.role, permission, room.archived),
  };
}
