import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as connectTo, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ClientToServerEvents, ServerToClientEvents } from '@workra/shared';
import { createApp } from '../../src/app.js';
import { initRealtime, shutdownRealtime } from '../../src/realtime/io.js';
import * as authService from '../../src/services/auth.service.js';
import * as messageService from '../../src/services/message.service.js';
import * as roomService from '../../src/services/room.service.js';
import * as sessionService from '../../src/services/session.service.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import { addMember, newRoom, newUser, useDatabase } from '../setup.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

useDatabase();

let server: http.Server;
let url: string;
const open: Client[] = [];

beforeAll(async () => {
  server = http.createServer(createApp());
  initRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
  for (const socket of open.splice(0)) socket.disconnect();
});

afterAll(() => shutdownRealtime());

function connect(token?: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const socket: Client = connectTo(url, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    open.push(socket);
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const join = (socket: Client, roomId: string) =>
  new Promise<{ ok: boolean; error?: string }>((resolve) => {
    socket.emit('room:join', roomId, resolve);
  });

const nextChange = (socket: Client) =>
  new Promise<{ roomId: string; topic: string }>((resolve) => socket.once('room:changed', resolve));

const gone = (socket: Client) =>
  new Promise<void>((resolve) => socket.once('disconnect', () => resolve()));

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('sockets', () => {
  it('turns away connections without a token, or with a bad one', async () => {
    await expect(connect()).rejects.toThrow('invalid access token');
    await expect(connect('nope')).rejects.toThrow('invalid access token');
  });

  it('turns away a token whose sign-in has ended', async () => {
    const user = await newUser();
    await authService.logout(user.refreshToken);
    await expect(connect(user.accessToken)).rejects.toThrow('invalid access token');
  });

  it('lets members into a room and nobody else', async () => {
    const { owner, roomId } = await newRoom();
    const outsider = await newUser();
    expect(await join(await connect(owner.accessToken), roomId)).toEqual({ ok: true });

    const socket = await connect(outsider.accessToken);
    expect(await join(socket, roomId)).toEqual({ ok: false, error: 'not a member of this room' });
    expect(await join(socket, 'garbage')).toMatchObject({ ok: false });
    expect(await join(socket, { $ne: null } as unknown as string)).toMatchObject({ ok: false });
  });

  it('says that something changed, without saying what', async () => {
    const { owner, roomId } = await newRoom();
    const member = await addMember(owner.id, roomId);
    const socket = await connect(member.accessToken);
    await join(socket, roomId);

    const change = nextChange(socket);
    await messageService.sendMessage(owner.id, roomId, { content: 'the launch is off' });
    expect(await change).toEqual({ roomId, topic: 'messages' });
  });

  it('keeps rooms apart', async () => {
    const { owner, roomId } = await newRoom();
    const other = await roomService.createRoom(owner.id, 'another room');
    const socket = await connect(owner.accessToken);
    await join(socket, other.id);

    let heard = false;
    socket.on('room:changed', () => (heard = true));
    await messageService.sendMessage(owner.id, roomId, { content: 'not for you' });
    await pause(150);
    expect(heard).toBe(false);
  });

  it('cuts a removed member off while their socket is still open', async () => {
    const { owner, roomId } = await newRoom();
    const member = await addMember(owner.id, roomId);
    const socket = await connect(member.accessToken);
    await join(socket, roomId);

    await roomService.removeMember(owner.id, roomId, member.id);
    let heard = false;
    socket.on('room:changed', () => (heard = true));
    await messageService.sendMessage(owner.id, roomId, { content: 'now that they are gone' });
    await pause(150);

    expect(heard).toBe(false);
    expect(await join(socket, roomId)).toMatchObject({ ok: false });
  });

  it('drops the socket on sign-out', async () => {
    const user = await newUser();
    const closed = gone(await connect(user.accessToken));
    await authService.logout(user.refreshToken);
    await closed;
  });

  it('drops the socket when its token expires', async () => {
    const user = await newUser();
    const [sessionId] = user.refreshToken.split('.');
    const now = Date.now();
    const realNow = Date.now;
    // signed 14m59s ago, so it has about a second left.
    Date.now = () => now - (15 * 60 - 1) * 1000;
    const token = signAccessToken(user.id, sessionId);
    Date.now = realNow;

    const closed = gone(await connect(token));
    await closed;
    expect(realNow() - now).toBeLessThan(5000);
  });

  it('tells you when your role changes, wherever you are in the app', async () => {
    const { owner, roomId } = await newRoom();
    const member = await addMember(owner.id, roomId);
    const socket = await connect(member.accessToken);
    const change = new Promise((resolve) => socket.once('user:changed', resolve));
    await roomService.setMemberRole(owner.id, roomId, member.id, 'client');
    expect(await change).toEqual({ topic: 'rooms' });
  });

  it('tells your other tabs when a timer starts', async () => {
    const { owner, roomId } = await newRoom();
    const socket = await connect(owner.accessToken);
    const change = new Promise((resolve) => socket.once('user:changed', resolve));
    await sessionService.startSession(owner.id, roomId, { intent: 'wireframes' });
    expect(await change).toEqual({ topic: 'timer' });
  });
});
