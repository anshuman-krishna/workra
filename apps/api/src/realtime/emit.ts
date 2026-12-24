import type { Types } from 'mongoose';
import type { RoomTopic, UserTopic } from '@workra/shared';
import { getIO } from './io.js';

type Id = string | Types.ObjectId;

// a push says what changed, never what it changed to. browsers refetch over http, where
// every read is checked, so nothing can leak to a socket that should have been closed.
export function tellRoom(roomId: Id, topic: RoomTopic): void {
  getIO()?.to(`room:${String(roomId)}`).emit('room:changed', { roomId: String(roomId), topic });
}

export function tellUser(userId: Id, topic: UserTopic): void {
  getIO()?.to(`user:${String(userId)}`).emit('user:changed', { topic });
}

export function closeRoomFor(userId: Id, roomId: Id): void {
  getIO()?.in(`user:${String(userId)}`).socketsLeave(`room:${String(roomId)}`);
  tellUser(userId, 'rooms');
}

export function disconnectSessions(sessionIds: string[]): void {
  const io = getIO();
  if (!io || sessionIds.length === 0) return;
  io.in(sessionIds.map((id) => `session:${id}`)).disconnectSockets(true);
}
