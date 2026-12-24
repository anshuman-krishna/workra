import { Types } from 'mongoose';
import type {
  CreateInviteInput,
  InvitePreview,
  NewInvite,
  PendingInvite,
  PublicRoom,
  RoomMember,
  RoomRole,
  UpdateRoomInput,
} from '@workra/shared';
import { can } from '@workra/shared';
import { env } from '../config/env.js';
import { Invite, type IInvite } from '../models/invite.model.js';
import { Membership } from '../models/membership.model.js';
import { Room, type IRoom } from '../models/room.model.js';
import { Session } from '../models/session.model.js';
import { Task } from '../models/task.model.js';
import { closeRoomFor, tellRoom, tellUser } from '../realtime/emit.js';
import { badRequest, conflict, isDuplicateKey, notFound } from '../utils/errors.js';
import { inviteCode, sha256 } from '../utils/tokens.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { loadPeople } from './people.js';
import { closeTimersIn } from './session.service.js';

function toPublicRoom(room: IRoom, role: RoomRole, memberCount: number): PublicRoom {
  return {
    id: String(room._id),
    name: room.name,
    ownerId: String(room.ownerId),
    role,
    memberCount,
    archived: room.archivedAt != null,
    createdAt: room.createdAt.toISOString(),
    billing: can(role, 'money.read')
      ? {
          hourlyRate: room.hourlyRate ?? null,
          currency: room.currency ?? 'EUR',
          taxPercent: room.taxPercent ?? null,
          clientDetails: room.clientDetails ?? null,
        }
      : null,
  };
}

export async function loadRoom(roomId: string | Types.ObjectId): Promise<IRoom> {
  const room = await Room.findById(roomId).lean();
  if (!room) throw notFound('room not found');
  return room;
}

export async function createRoom(userId: string, name: string): Promise<PublicRoom> {
  const room = await Room.create({ name, ownerId: userId });
  await Membership.create({ userId, roomId: room._id, role: 'owner' });
  void activityLog.record({ userId, roomId: room._id, type: 'room_created', metadata: { name } });
  return toPublicRoom(room, 'owner', 1);
}

export async function listUserRooms(userId: string): Promise<PublicRoom[]> {
  const memberships = await Membership.find({ userId }).lean();
  const roomIds = memberships.map((m) => m.roomId);
  const [rooms, counts] = await Promise.all([
    Room.find({ _id: { $in: roomIds } }).sort({ name: 1 }).lean(),
    Membership.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { roomId: { $in: roomIds } } },
      { $group: { _id: '$roomId', count: { $sum: 1 } } },
    ]),
  ]);
  const roleOf = new Map(memberships.map((m) => [String(m.roomId), m.role]));
  const countOf = new Map(counts.map((c) => [String(c._id), c.count]));
  return rooms.map((room) => {
    const id = String(room._id);
    return toPublicRoom(room, roleOf.get(id) as RoomRole, countOf.get(id) ?? 1);
  });
}

export async function getRoom(userId: string, roomId: string): Promise<PublicRoom> {
  const role = await assertCan(userId, roomId, 'room.read');
  const [room, memberCount] = await Promise.all([
    loadRoom(roomId),
    Membership.countDocuments({ roomId }),
  ]);
  return toPublicRoom(room, role, memberCount);
}

export async function updateRoom(
  userId: string,
  roomId: string,
  input: UpdateRoomInput,
): Promise<PublicRoom> {
  await assertCan(userId, roomId, 'room.manage');
  const { archived, ...fields } = input;

  if (fields.currency && fields.currency !== (await loadRoom(roomId)).currency) {
    // entries keep the rate they were logged at, and a rate is only a number in some currency.
    if (await Session.exists({ roomId, rate: { $ne: null } })) {
      throw conflict('time has already been logged at a rate in the current currency');
    }
  }

  await Room.updateOne(
    { _id: roomId },
    {
      $set: {
        ...fields,
        ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }),
      },
    },
    { runValidators: true },
  );
  if (archived) await closeTimersIn(roomId);
  tellRoom(roomId, 'room');
  return getRoom(userId, roomId);
}

export async function listRoomMembers(userId: string, roomId: string): Promise<RoomMember[]> {
  await assertCan(userId, roomId, 'room.read');
  const memberships = await Membership.find({ roomId }).sort({ joinedAt: 1 }).limit(500).lean();
  const person = await loadPeople(memberships.map((m) => m.userId));
  return memberships.map((m) => ({
    ...person(m.userId),
    role: m.role,
    joinedAt: m.joinedAt.toISOString(),
  }));
}

async function memberOrThrow(roomId: string, memberId: string) {
  const membership = await Membership.findOne({ roomId, userId: toId(memberId, 'member') });
  if (!membership) throw notFound('member not found');
  if (membership.role === 'owner') throw badRequest("the owner's place in a room is fixed");
  return membership;
}

export async function setMemberRole(
  userId: string,
  roomId: string,
  memberId: string,
  role: Exclude<RoomRole, 'owner'>,
): Promise<void> {
  await assertCan(userId, roomId, 'room.manage');
  const membership = await memberOrThrow(roomId, memberId);
  membership.role = role;
  await membership.save();
  if (!can(role, 'time.track')) await closeTimersIn(roomId, memberId);
  tellRoom(roomId, 'people');
  // their menu and their list of rooms depend on it.
  tellUser(memberId, 'rooms');
}

async function endMembership(roomId: string, memberId: string): Promise<void> {
  await Membership.deleteOne({ roomId, userId: memberId });
  closeRoomFor(memberId, roomId);
  await closeTimersIn(roomId, memberId);
  await Task.updateMany(
    { roomId, assignedTo: memberId, status: { $ne: 'done' } },
    { $set: { assignedTo: null } },
  );
  tellRoom(roomId, 'people');
}

export async function removeMember(
  userId: string,
  roomId: string,
  memberId: string,
): Promise<void> {
  await assertCan(userId, roomId, 'room.manage');
  await memberOrThrow(roomId, memberId);
  const person = await loadPeople([memberId]);
  await endMembership(roomId, memberId);
  void activityLog.record({
    userId,
    roomId,
    type: 'member_removed',
    entityId: memberId,
    metadata: { name: person(memberId).displayName },
  });
}

export async function leaveRoom(userId: string, roomId: string): Promise<void> {
  await assertCan(userId, roomId, 'room.read');
  await memberOrThrow(roomId, userId);
  await endMembership(roomId, userId);
  void activityLog.record({ userId, roomId, type: 'member_left' });
}

function toPendingInvite(invite: IInvite): PendingInvite {
  return {
    id: String(invite._id),
    role: invite.role,
    expiresAt: invite.expiresAt.toISOString(),
    createdAt: invite.createdAt.toISOString(),
  };
}

export async function createInvite(
  userId: string,
  roomId: string,
  input: CreateInviteInput,
): Promise<NewInvite> {
  await assertCan(userId, roomId, 'room.manage');
  const code = inviteCode();
  const invite = await Invite.create({
    roomId,
    createdBy: userId,
    codeHash: sha256(code),
    role: input.role,
    expiresAt: new Date(Date.now() + input.expiresInDays * 86_400_000),
  });
  return { ...toPendingInvite(invite), code, link: `${env.WEB_ORIGIN}/join/${code}` };
}

export async function listInvites(userId: string, roomId: string): Promise<PendingInvite[]> {
  await assertCan(userId, roomId, 'room.manage');
  const invites = await Invite.find({ roomId, usedBy: null, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return invites.map(toPendingInvite);
}

export async function revokeInvite(
  userId: string,
  roomId: string,
  inviteId: string,
): Promise<void> {
  await assertCan(userId, roomId, 'room.manage');
  const { deletedCount } = await Invite.deleteOne({
    _id: toId(inviteId, 'invite'),
    roomId,
    usedBy: null,
  });
  if (deletedCount === 0) throw notFound('invite not found');
}

const usable = (code: string) => ({
  codeHash: sha256(code),
  usedBy: null,
  expiresAt: { $gt: new Date() },
});

const noSuchInvite = () => notFound('this invite is wrong, used, or expired');

export async function previewInvite(code: string): Promise<InvitePreview> {
  const invite = await Invite.findOne(usable(code)).lean();
  if (!invite) throw noSuchInvite();
  const [room, person] = await Promise.all([
    loadRoom(invite.roomId),
    loadPeople([invite.createdBy]),
  ]);
  return {
    roomName: room.name,
    ownerName: person(invite.createdBy).displayName,
    role: invite.role,
  };
}

export async function joinRoom(userId: string, code: string): Promise<PublicRoom> {
  const invite = await Invite.findOne(usable(code)).lean();
  if (!invite) throw noSuchInvite();
  const roomId = String(invite.roomId);

  // someone already in the room following a link shouldn't burn it.
  if (await Membership.exists({ userId, roomId })) return getRoom(userId, roomId);

  // claimed in one step, so the same code can't admit two people at once.
  const claimed = await Invite.findOneAndUpdate(
    { _id: invite._id, usedBy: null },
    { $set: { usedBy: userId } },
  );
  if (!claimed) throw noSuchInvite();

  try {
    await Membership.create({ userId, roomId, role: invite.role });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
  }
  void activityLog.record({ userId, roomId, type: 'room_joined' });
  tellRoom(roomId, 'people');
  return getRoom(userId, roomId);
}
