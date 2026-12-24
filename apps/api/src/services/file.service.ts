import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { Types } from 'mongoose';
import { can, type FileWithUrl, type PublicFile } from '@workra/shared';
import { env } from '../config/env.js';
import { currentFiles, FileModel, type FileDoc, type IFile } from '../models/file.model.js';
import { tellRoom } from '../realtime/emit.js';
import { storage } from '../storage/index.js';
import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  isDuplicateKey,
  notFound,
} from '../utils/errors.js';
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

// the rows are what counts. bytes that could not be removed are logged, nobody has to wait
// for them.
async function discard(keys: string[]): Promise<void> {
  const results = await Promise.allSettled(keys.map((key) => storage.delete(key)));
  const left = keys.filter((_, i) => results[i].status === 'rejected');
  if (left.length > 0) logger.error({ keys: left }, 'could not delete stored files');
}

// uploads that arrive together all read the same newest version. the unique index lets one
// of them have the next number and the others look again.
async function addVersion(
  row: Pick<IFile, 'name' | 'mimeType' | 'size' | 'storageKey'> & {
    roomId: string;
    uploadedBy: string;
  },
): Promise<FileDoc> {
  for (let tries = 0; tries < 20; tries += 1) {
    const newest = await FileModel.findOne({ roomId: row.roomId, name: row.name })
      .sort({ version: -1 })
      .select('version')
      .lean();
    try {
      return await FileModel.create({ ...row, version: (newest?.version ?? 0) + 1 });
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }
  }
  throw conflict('too many uploads of this file at once, try again');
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

  let file: FileDoc | undefined;
  try {
    file = await addVersion({
      roomId,
      name,
      mimeType,
      size: input.buffer.length,
      storageKey,
      uploadedBy: userId,
    });
    // uploads side by side each passed the check above alone. this one counts them together.
    await assertRoomFor(roomId, 0);
  } catch (err) {
    await file?.deleteOne();
    await discard([storageKey]);
    throw err;
  }

  void activityLog.record({
    userId,
    roomId,
    type: file.version > 1 ? 'file_versioned' : 'file_uploaded',
    entityId: file._id,
    metadata: { name, ...(file.version > 1 ? { version: file.version } : {}) },
  });
  tellRoom(roomId, 'files');
  return (await toPublicFiles([file]))[0];
}

export async function listFiles(userId: string, roomId: string): Promise<PublicFile[]> {
  await assertCan(userId, roomId, 'room.read');
  return toPublicFiles(await currentFiles({ roomId: toId(roomId, 'room') }, 500));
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
  const versions = await FileModel.find({ roomId: file.roomId, name: file.name })
    .sort({ version: -1 })
    .limit(200)
    .lean();
  return toPublicFiles(versions);
}

// removes the file with its whole history.
export async function deleteFile(userId: string, fileId: string): Promise<void> {
  const file = await readable(userId, fileId);
  const role = await assertCan(userId, file.roomId, 'files.write');
  const versions = await FileModel.find({ roomId: file.roomId, name: file.name }).lean();
  const allMine = versions.every((v) => String(v.uploadedBy) === userId);
  if (!allMine && !can(role, 'files.delete_any')) {
    throw forbidden('only the room owner can delete files other people uploaded');
  }

  // only what was checked above. a version that arrives in the meantime stays.
  await FileModel.deleteMany({ _id: { $in: versions.map((v) => v._id) } });
  await discard(versions.map((v) => v.storageKey));

  void activityLog.record({
    userId,
    roomId: file.roomId,
    type: 'file_deleted',
    entityId: file._id,
    metadata: { name: file.name },
  });
  tellRoom(file.roomId, 'files');
}
