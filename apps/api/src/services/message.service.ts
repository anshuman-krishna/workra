import type {
  CreateMessageInput,
  ListMessagesQuery,
  MessageAttachment,
  PublicMessage,
} from '@workra/shared';
import { FileModel } from '../models/file.model.js';
import { Message, type IMessage } from '../models/message.model.js';
import { tellRoom } from '../realtime/emit.js';
import { badRequest, forbidden, notFound, tooMany } from '../utils/errors.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { loadPeople } from './people.js';

const PER_MINUTE = 20;

// counted in the database, so the limit holds across restarts and more than one instance.
async function checkPace(userId: string, roomId: string): Promise<void> {
  const recent = await Message.find({
    roomId,
    senderId: userId,
    createdAt: { $gt: new Date(Date.now() - 60_000) },
  })
    .sort({ createdAt: 1 })
    .select('createdAt')
    .lean();
  if (recent.length < PER_MINUTE) return;
  const retryAfter = Math.max(
    1,
    Math.ceil((recent[0].createdAt.getTime() + 60_000 - Date.now()) / 1000),
  );
  throw tooMany(`that is a lot of messages. try again in ${retryAfter}s.`, { retryAfter });
}

async function toPublicMessages(messages: IMessage[]): Promise<PublicMessage[]> {
  const [person, files] = await Promise.all([
    loadPeople(messages.map((m) => m.senderId)),
    FileModel.find({ _id: { $in: messages.flatMap((m) => m.attachmentFileIds) } })
      .select('name mimeType size')
      .lean(),
  ]);
  const fileById = new Map(
    files.map((f): [string, MessageAttachment] => [
      String(f._id),
      { id: String(f._id), name: f.name, mimeType: f.mimeType, size: f.size },
    ]),
  );
  return messages.map((m) => ({
    id: String(m._id),
    roomId: String(m.roomId),
    content: m.content,
    sender: person(m.senderId),
    // a file deleted since is left out.
    attachments: m.attachmentFileIds.flatMap((id) => fileById.get(String(id)) ?? []),
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function sendMessage(
  userId: string,
  roomId: string,
  input: CreateMessageInput,
): Promise<PublicMessage> {
  await assertCan(userId, roomId, 'chat.write');
  await checkPace(userId, roomId);

  const attachmentFileIds = [
    ...new Set(input.attachmentFileIds?.map((id) => String(toId(id, 'attachment')))),
  ];
  const found = await FileModel.countDocuments({ _id: { $in: attachmentFileIds }, roomId });
  if (found !== attachmentFileIds.length) {
    throw badRequest('one or more attachments do not belong to this room');
  }

  const message = await Message.create({
    roomId,
    senderId: userId,
    content: input.content,
    attachmentFileIds,
  });
  void activityLog.record({ userId, roomId, type: 'message_sent', entityId: message._id });
  tellRoom(roomId, 'messages');
  return (await toPublicMessages([message]))[0];
}

export async function listMessages(
  userId: string,
  roomId: string,
  query: ListMessagesQuery,
): Promise<PublicMessage[]> {
  await assertCan(userId, roomId, 'room.read');
  const messages = await Message.find({
    roomId,
    deletedAt: null,
    ...(query.before ? { createdAt: { $lt: new Date(query.before) } } : {}),
  })
    .sort({ createdAt: -1, _id: 1 })
    .limit(query.limit)
    .lean();
  return toPublicMessages(messages);
}

export async function deleteMessage(userId: string, messageId: string): Promise<void> {
  const message = await Message.findById(toId(messageId, 'message'));
  if (!message || message.deletedAt) throw notFound('message not found');
  await assertCan(userId, message.roomId, 'chat.write');
  if (String(message.senderId) !== userId) throw forbidden("cannot delete others' messages");

  message.deletedAt = new Date();
  await message.save();
  tellRoom(message.roomId, 'messages');
}
