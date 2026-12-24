export type RoomTopic =
  | 'room'
  | 'people'
  | 'sessions'
  | 'tasks'
  | 'files'
  | 'messages'
  | 'events';
export type UserTopic = 'timer' | 'rooms';

export interface ServerToClientEvents {
  'room:changed': (change: { roomId: string; topic: RoomTopic }) => void;
  'user:changed': (change: { topic: UserTopic }) => void;
}

export interface ClientToServerEvents {
  'room:join': (roomId: string, ack?: (res: { ok: boolean; error?: string }) => void) => void;
  'room:leave': (roomId: string) => void;
}
