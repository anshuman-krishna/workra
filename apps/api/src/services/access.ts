import { Types } from 'mongoose';
import { can, type Permission, type RoomRole } from '@workra/shared';
import { Membership } from '../models/membership.model.js';
import { Room } from '../models/room.model.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';

// ids arrive in urls. a malformed one is simply something that doesn't exist.
export function toId(value: string, what: string): Types.ObjectId {
  if (!/^[a-f0-9]{24}$/i.test(value)) throw notFound(`${what} not found`);
  return new Types.ObjectId(value);
}

// the only door into a room. every service function that touches room data comes through
// here with the permission it needs, whatever route or socket it was called from.
export async function assertCan(
  userId: string,
  roomId: string | Types.ObjectId,
  permission: Permission,
): Promise<RoomRole> {
  const room = toId(String(roomId), 'room');
  const membership = await Membership.findOne({ userId, roomId: room }).select('role').lean();
  if (!membership) throw forbidden('not a member of this room');
  if (!can(membership.role, permission)) {
    throw forbidden(`a ${membership.role} cannot do this`);
  }
  if (!can(membership.role, permission, true)) {
    const archived = await Room.exists({ _id: room, archivedAt: { $ne: null } });
    if (archived) throw badRequest('this room is archived');
  }
  return membership.role;
}
