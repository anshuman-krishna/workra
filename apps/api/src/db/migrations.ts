import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

type Db = NonNullable<typeof mongoose.connection.db>;

// each step is safe to run twice, so two instances booting together is fine. new fields on
// sessions and rooms all have defaults and need no migration.
const steps: Array<{ name: string; run: (db: Db) => Promise<void> }> = [
  {
    // six character codes that never expired are gone, invites are their own collection now.
    // the unique index has to go too or a second room without a code would collide with
    // the first.
    name: '2026-12-drop-room-invite-codes',
    run: async (db) => {
      const rooms = db.collection('rooms');
      const indexes = await rooms.indexes().catch(() => []);
      if (indexes.some((i) => i.name === 'inviteCode_1')) await rooms.dropIndex('inviteCode_1');
      await rooms.updateMany({}, { $unset: { inviteCode: '' } });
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
