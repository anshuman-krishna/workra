import type { SearchResult } from '@workra/shared';
import { FileModel } from '../models/file.model.js';
import { Membership } from '../models/membership.model.js';
import { Room } from '../models/room.model.js';
import { Session } from '../models/session.model.js';
import { Task } from '../models/task.model.js';

const PER_KIND = 8;

// titles are short and rooms are small, so a case-insensitive scan inside the caller's own
// rooms does the job without a search index.
export async function search(userId: string, q: string): Promise<SearchResult[]> {
  const roomIds = (await Membership.find({ userId }).select('roomId').lean()).map((m) => m.roomId);
  const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const scope = { roomId: { $in: roomIds } };
  const [rooms, tasks, sessions, files] = await Promise.all([
    Room.find({ _id: { $in: roomIds } }).select('name').lean(),
    Task.find({ ...scope, title: pattern }).sort({ updatedAt: -1 }).limit(PER_KIND).lean(),
    Session.find({ ...scope, $or: [{ intent: pattern }, { summary: pattern }] })
      .sort({ startTime: -1 })
      .limit(PER_KIND)
      .lean(),
    FileModel.find({ ...scope, isLatest: true, name: pattern })
      .sort({ createdAt: -1 })
      .limit(PER_KIND)
      .lean(),
  ]);
  const nameOf = new Map(rooms.map((r) => [String(r._id), r.name]));
  const hit = (
    kind: SearchResult['kind'],
    row: { _id: unknown; roomId: unknown },
    title: string,
    at: Date | null = null,
  ): SearchResult => ({
    kind,
    id: String(row._id),
    roomId: String(row.roomId),
    roomName: nameOf.get(String(row.roomId)) ?? '',
    title,
    at: at?.toISOString() ?? null,
  });
  return [
    ...rooms
      .filter((r) => pattern.test(r.name))
      .slice(0, PER_KIND)
      .map((r) => hit('room', { _id: r._id, roomId: r._id }, r.name)),
    ...tasks.map((t) => hit('task', t, t.title)),
    ...sessions.map((s) => hit('session', s, s.intent, s.startTime)),
    ...files.map((f) => hit('file', f, f.name, f.createdAt)),
  ];
}
