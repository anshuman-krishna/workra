import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { runMigrations } from './migrations.js';

mongoose.set('strictQuery', true);

const lost = () => logger.warn('mongo disconnected');

export async function connectDatabase(uri = env.MONGODB_URI): Promise<void> {
  // collections and indexes wait for the migrations. one of those drops an index the models
  // no longer want, and a collection that appears while one reads from it stops the read.
  await mongoose.connect(uri, { autoCreate: false, autoIndex: false }).catch((err: Error) => {
    // the driver would print forty lines of its insides around this one.
    logger.fatal(`can't open the database, check MONGODB_URI. ${err.message}`);
    process.exit(1);
  });
  await runMigrations();
  await Promise.all(
    Object.values(mongoose.models).map(async (model) => {
      await model.createCollection();
      await model.createIndexes();
    }),
  );
  mongoose.connection.on('disconnected', lost);
}

export async function disconnectDatabase(): Promise<void> {
  mongoose.connection.off('disconnected', lost);
  await mongoose.disconnect();
}
