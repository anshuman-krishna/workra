import type { AdminRoom, AdminStats, AdminUser, Page } from '@workra/shared';
import { Membership } from '../models/membership.model.js';
import { Room } from '../models/room.model.js';
import { Session } from '../models/session.model.js';
import { User } from '../models/user.model.js';
import { counters } from '../utils/counters.js';

const PAGE_SIZE = 25;

export async function getStats(): Promise<AdminStats> {
  const [userCount, roomCount, sessionCount] = await Promise.all([
    User.estimatedDocumentCount(),
    Room.estimatedDocumentCount(),
    Session.estimatedDocumentCount(),
  ]);
  return {
    userCount,
    roomCount,
    sessionCount,
    requestsSinceBoot: counters.requests,
    errorsSinceBoot: counters.errors,
  };
}

const paged = <T>(items: T[], total: number, page: number): Page<T> => ({
  items,
  total,
  page,
  pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
});

const newest = { sort: { createdAt: -1, _id: 1 } } as const;

export async function listUsers(page: number): Promise<Page<AdminUser>> {
  const [users, total] = await Promise.all([
    User.find({}, null, { ...newest, skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE }).lean(),
    User.countDocuments(),
  ]);
  return paged(
    users.map((u) => ({
      id: String(u._id),
      name: u.name,
      email: u.email,
      role: u.role,
      createdAt: u.createdAt.toISOString(),
    })),
    total,
    page,
  );
}

// names and sizes only. running the server doesn't make someone a member of its rooms.
export async function listRooms(page: number): Promise<Page<AdminRoom>> {
  const [rooms, total] = await Promise.all([
    Room.find({}, null, { ...newest, skip: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE }).lean(),
    Room.countDocuments(),
  ]);
  const counts = await Membership.aggregate<{ _id: unknown; count: number }>([
    { $match: { roomId: { $in: rooms.map((r) => r._id) } } },
    { $group: { _id: '$roomId', count: { $sum: 1 } } },
  ]);
  const countOf = new Map(counts.map((c) => [String(c._id), c.count]));
  return paged(
    rooms.map((r) => ({
      id: String(r._id),
      name: r.name,
      memberCount: countOf.get(String(r._id)) ?? 0,
      createdAt: r.createdAt.toISOString(),
    })),
    total,
    page,
  );
}
