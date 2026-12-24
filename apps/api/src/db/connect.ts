import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { runMigrations } from './migrations.js';

mongoose.set('strictQuery', true);

export async function connectDatabase(uri = env.MONGODB_URI): Promise<void> {
  // indexes are built after migrations, since one of them drops an index the models no
  // longer want.
  await mongoose.connect(uri, { autoIndex: false });
  await runMigrations();
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()));
  mongoose.connection.on('disconnected', () => logger.warn('mongo disconnected'));
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
