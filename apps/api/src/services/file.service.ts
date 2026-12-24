import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { Types } from 'mongoose';
import { can, type FileWithUrl, type PublicFile } from '@workra/shared';
import { env } from '../config/env.js';
import { FileModel, type FileDoc, type IFile } from '../models/file.model.js';
import { tellRoom } from '../realtime/emit.js';
import { storage } from '../storage/index.js';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { loadPeople } from './people.js';

// things that run when double-clicked. a client portal has no business passing them on.
const BLOCKED_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.com', '.msi', '.scr', '.pif', '.vbs', '.js', '.wsh', '.wsf', '.ps1',
  '.hta', '.lnk', '.jar',
]);
const BLOCKED_TYPES = new Set([
  'application/x-msdownload',
  'application/x-elf',
  'application/x-mach-binary',
  'application/x-ms-shortcut',
  'application/java-vm',
]);

async function toPublicFiles(files: IFile[]): Promise<PublicFile[]> {
  const person = await loadPeople(files.map((f) => f.uploadedBy));
  return files.map((file) => ({
    id: String(file._id),
    roomId: String(file.roomId),
    name: file.name,
    mimeType: file.mimeType,
    size: file.size,
    version: file.version,
    rootFileId: String(file.rootFileId),
    isLatest: file.isLatest,
    uploadedBy: person(file.uploadedBy),
    createdAt: file.createdAt.toISOString(),
  }));
}

// control characters break headers, and bidi overrides make "gpj.exe" read as "exe.jpg".
// windows drops trailing dots, which would hide an extension from the check below.
function cleanName(raw: string): string {
  const name = path
    .basename(raw.replaceAll('\\', '/'))
    .normalize('NFC')
    .replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/[. ]+$/, '')
    .trim();
  if (!name) throw badRequest('file name required');
  if (name.length > 255) throw badRequest('file name too long');
  return name;
}

// the type is read from the bytes. what the browser claimed is not used.
async function sniff(name: string, buffer: Buffer): Promise<string> {
  const detected = (await fileTypeFromBuffer(buffer))?.mime;
  const extension = path.extname(name).toLowerCase();
  if (BLOCKED_EXTENSIONS.has(extension) || (detected && BLOCKED_TYPES.has(detected))) {
    throw badRequest('programs and scripts cannot be uploaded');
  }
  if (detected) return detected;
  const isText = !buffer.includes(0) && buffer.toString('utf8').indexOf('\ufffd') === -1;
  return isText ? 'text/plain' : 'application/octet-stream';
}

export async function assertCanUpload(userId: string, roomId: string): Promise<void> {
  await assertCan(userId, roomId, 'files.write');
}

async function assertRoomFor(roomId: string, size: number): Promise<void> {
  const [used] = await FileModel.aggregate<{ total: number }>([
    { $match: { roomId: new Types.ObjectId(roomId) } },
    { $group: { _id: null, total: { $sum: '$size' } } },
  ]);
  if ((used?.total ?? 0) + size > env.STORAGE_ROOM_QUOTA_BYTES) {
    throw new AppError(413, 'quota_exceeded', 'this room is out of storage');
  }
}

export async function uploadFile(
  userId: string,
  roomId: string,
  input: { name: string; buffer: Buffer },
): Promise<PublicFile> {
  await assertCanUpload(userId, roomId);
  if (input.buffer.length === 0) throw badRequest('file is empty');
  const name = cleanName(input.name);
  const mimeType = await sniff(name, input.buffer);
  await assertRoomFor(roomId, input.buffer.length);

  const extension = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 16);
  const storageKey = `rooms/${roomId}/${randomBytes(16).toString('hex')}${extension}`;
  await storage.put(storageKey, input.buffer, mimeType);

  const previous = await FileModel.findOneAndUpdate(
    { roomId, name, isLatest: true },
    { $set: { isLatest: false } },
  );

  let file: FileDoc;
  try {
    const _id = new Types.ObjectId();
    file = await FileModel.create({
      _id,
      roomId,
      rootFileId: previous?.rootFileId ?? _id,
      name,
      mimeType,
      size: input.buffer.length,
      storageKey,
      version: (previous?.version ?? 0) + 1,
      uploadedBy: userId,
    });
  } catch (err) {
    if (previous) await FileModel.updateOne({ _id: previous._id }, { $set: { isLatest: true } });
    await storage.delete(storageKey);
    throw err;
  }

  void activityLog.record({
    userId,
    roomId,
    type: previous ? 'file_versioned' : 'file_uploaded',
    entityId: file._id,
    metadata: { name, ...(previous ? { version: file.version } : {}) },
  });
  tellRoom(roomId, 'files');
  return (await toPublicFiles([file]))[0];
}

export async function listFiles(userId: string, roomId: string): Promise<PublicFile[]> {
  await assertCan(userId, roomId, 'room.read');
  const files = await FileModel.find({ roomId, isLatest: true })
    .sort({ createdAt: -1, _id: 1 })
    .limit(500)
    .lean();
  return toPublicFiles(files);
}

async function readable(userId: string, fileId: string): Promise<IFile> {
  const file = await FileModel.findById(toId(fileId, 'file')).lean();
  if (!file) throw notFound('file not found');
  await assertCan(userId, file.roomId, 'room.read');
  return file;
}

export async function getFileWithUrl(userId: string, fileId: string): Promise<FileWithUrl> {
  const file = await readable(userId, fileId);
  const [link, [shown]] = await Promise.all([
    storage.link(file.storageKey, file.name),
    toPublicFiles([file]),
  ]);
  return { ...shown, downloadUrl: link.url, expiresAt: link.expiresAt.toISOString() };
}

export async function listFileVersions(userId: string, fileId: string): Promise<PublicFile[]> {
  const file = await readable(userId, fileId);
  const versions = await FileModel.find({ rootFileId: file.rootFileId })
    .sort({ version: -1, _id: 1 })
    .limit(200)
    .lean();
  return toPublicFiles(versions);
}

// removes the file with its whole history.
export async function deleteFile(userId: string, fileId: string): Promise<void> {
  const file = await readable(userId, fileId);
  const role = await assertCan(userId, file.roomId, 'files.write');
  const versions = await FileModel.find({ rootFileId: file.rootFileId }).lean();
  const allMine = versions.every((v) => String(v.uploadedBy) === userId);
  if (!allMine && !can(role, 'files.delete_any')) {
    throw forbidden('only the room owner can delete files other people uploaded');
  }

  await FileModel.deleteMany({ rootFileId: file.rootFileId });
  const results = await Promise.allSettled(versions.map((v) => storage.delete(v.storageKey)));
  const orphaned = versions.filter((_, i) => results[i].status === 'rejected');
  if (orphaned.length > 0) {
    logger.error({ keys: orphaned.map((v) => v.storageKey) }, 'could not delete stored files');
  }

  void activityLog.record({
    userId,
    roomId: file.roomId,
    type: 'file_deleted',
    entityId: file._id,
    metadata: { name: file.name },
  });
  tellRoom(file.roomId, 'files');
}
