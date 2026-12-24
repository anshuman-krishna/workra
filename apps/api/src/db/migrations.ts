import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

type Db = NonNullable<typeof mongoose.connection.db>;

const NO_SUCH_COLLECTION = 26;
const NO_SUCH_INDEX = 27;

async function dropIndex(db: Db, collection: string, name: string): Promise<void> {
  await db
    .collection(collection)
    .dropIndex(name)
    .catch((err: { code?: number }) => {
      if (err.code !== NO_SUCH_COLLECTION && err.code !== NO_SUCH_INDEX) throw err;
    });
}

// "março.pdf" read as latin-1 is "marÃ§o.pdf". turning it back only works if that is what
// happened: a name that was right all along isn't valid utf-8 when read this way.
function unmangle(name: string): string {
  const bytes = Buffer.from(name, 'latin1');
  if (bytes.toString('latin1') !== name) return name;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).normalize('NFC');
  } catch {
    return name;
  }
}

// each step is safe to run twice, so two instances booting together is fine. new fields on
// sessions and rooms all have defaults and need no migration.
const steps: Array<{ name: string; run: (db: Db) => Promise<void> }> = [
  {
    // six character codes that never expired are gone, invites are their own collection now.
    // the unique index has to go too or a second room without a code would collide with
    // the first.
    name: '2026-12-drop-room-invite-codes',
    run: async (db) => {
      await dropIndex(db, 'rooms', 'inviteCode_1');
      await db.collection('rooms').updateMany({}, { $unset: { inviteCode: '' } });
    },
  },
  {
    // sign-ins moved from an array on the user to the authsessions collection.
    name: '2026-12-drop-embedded-refresh-tokens',
    run: async (db) => {
      await db.collection('users').updateMany({}, { $unset: { refreshTokens: '', avatarSeed: '' } });
    },
  },
  {
    // the activity log kept the first 50 characters of every chat message, deleted ones too.
    name: '2026-12-drop-chat-previews',
    run: async (db) => {
      await db
        .collection('activitylogs')
        .updateMany({ type: 'message_sent' }, { $unset: { 'metadata.preview': '' } });
    },
  },
  {
    // uploads used to take file names for latin-1, so every accent came out as two characters.
    // left like that, the next upload of the same file would look like a new one.
    name: '2026-12-repair-file-names',
    run: async (db) => {
      const beyondAscii = { $regex: '[^ -~]' };
      for await (const { _id, name } of db.collection('files').find({ name: beyondAscii })) {
        await db.collection('files').updateOne({ _id }, { $set: { name: unmangle(name) } });
      }
      const log = db.collection('activitylogs');
      const mentions = log.find({ type: { $regex: '^file_' }, 'metadata.name': beyondAscii });
      for await (const { _id, metadata } of mentions) {
        await log.updateOne({ _id }, { $set: { 'metadata.name': unmangle(metadata.name) } });
      }
    },
  },
  {
    // two uploads of one name at the same moment could start two histories, or give one
    // number out twice. they become one history, numbered by date. every row and its bytes
    // stay. the index is built here, so the step only counts as done once no more can appear.
    name: '2026-12-join-file-histories',
    run: async (db) => {
      const files = db.collection('files');
      const forked = await files
        .aggregate<{ _id: { roomId: unknown; name: string } }>(
          [
            {
              $group: {
                _id: { roomId: '$roomId', name: '$name' },
                rows: { $sum: 1 },
                numbers: { $addToSet: '$version' },
              },
            },
            { $match: { $expr: { $lt: [{ $size: '$numbers' }, '$rows'] } } },
          ],
          { allowDiskUse: true },
        )
        .toArray();
      for (const { _id: file } of forked) {
        const rows = await files
          .find({ roomId: file.roomId, name: file.name }, { projection: { _id: 1 } })
          .sort({ createdAt: 1, _id: 1 })
          .toArray();
        await files.bulkWrite(
          rows.map(({ _id }, i) => ({
            updateOne: { filter: { _id }, update: { $set: { version: i + 1 } } },
          })),
        );
      }
      await files.createIndex({ roomId: 1, name: 1, version: -1 }, { unique: true });

      // which version is current follows from the number now.
      await dropIndex(db, 'files', 'roomId_1_isLatest_1_createdAt_-1');
      await dropIndex(db, 'files', 'rootFileId_1_version_-1');
      await dropIndex(db, 'files', 'roomId_1_name_1_isLatest_1');
      await files.updateMany({}, { $unset: { isLatest: '', rootFileId: '' } });
    },
  },
];

export async function runMigrations(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) throw new Error('migrations need an open connection');
  const done = db.collection<{ _id: string; at: Date }>('migrations');

  for (const step of steps) {
    if (await done.findOne({ _id: step.name })) continue;
    await step.run(db);
    await done.updateOne({ _id: step.name }, { $set: { at: new Date() } }, { upsert: true });
    logger.info({ migration: step.name }, 'migration applied');
  }
}
