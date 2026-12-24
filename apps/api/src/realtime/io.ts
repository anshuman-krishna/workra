import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@workra/shared';
import { env } from '../config/env.js';
import { authenticate } from '../middlewares/auth.js';
import { assertCan } from '../services/access.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

interface SocketData {
  userId: string;
  sessionId: string;
  expiresAt: number;
}

type NoEvents = Record<string, never>;
type IO = Server<ClientToServerEvents, ServerToClientEvents, NoEvents, SocketData>;
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, NoEvents, SocketData>;

const MAX_ROOMS = 50;

let io: IO | null = null;

export const getIO = () => io;

export function initRealtime(server: HttpServer): void {
  io = new Server(server, {
    cors: { origin: env.WEB_ORIGIN },
    // clients only ever send a room id.
    maxHttpBufferSize: 10_000,
  });

  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth.token;
    authenticate(typeof token === 'string' ? token : '').then(
      ({ userId, sessionId, expiresAt }) => {
        socket.data = { userId, sessionId, expiresAt };
        next();
      },
      () => next(new Error('invalid access token')),
    );
  });

  io.on('connection', (socket) => {
    const { userId, sessionId, expiresAt } = socket.data;
    void socket.join([`user:${userId}`, `session:${sessionId}`]);

    // a socket lives no longer than the token that opened it. the browser reconnects with
    // a fresh one.
    const expiry = setTimeout(() => socket.disconnect(true), expiresAt - Date.now());
    socket.on('disconnect', () => clearTimeout(expiry));

    socket.on('room:join', (roomId, ack) => void joinRoom(socket, roomId, ack));
    socket.on('room:leave', (roomId) => {
      if (typeof roomId === 'string') void socket.leave(`room:${roomId}`);
    });
  });
}

async function joinRoom(
  socket: AppSocket,
  roomId: unknown,
  ack: unknown,
): Promise<void> {
  const reply = typeof ack === 'function' ? (ack as (res: { ok: boolean; error?: string }) => void) : () => {};
  try {
    if (typeof roomId !== 'string') return reply({ ok: false, error: 'invalid room id' });
    if (socket.rooms.size > MAX_ROOMS) return reply({ ok: false, error: 'too many rooms' });
    await assertCan(socket.data.userId, roomId, 'room.read');
    await socket.join(`room:${roomId}`);
    reply({ ok: true });
  } catch (err) {
    if (!(err instanceof AppError)) logger.error({ err }, 'room:join failed');
    reply({ ok: false, error: err instanceof AppError ? err.message : 'could not join' });
  }
}

export async function shutdownRealtime(): Promise<void> {
  await io?.close();
  io = null;
}
