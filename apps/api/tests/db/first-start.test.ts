import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/db/connect.js';
import { logger } from '../../src/utils/logger.js';

// in a file of its own, since mongoose only sets up a model on the first connection.
it('makes the collections after the migrations, not next to them', async () => {
  const mongod = await MongoMemoryServer.create();
  createApp();
  const migrated = vi.spyOn(logger, 'info');
  const made = vi.spyOn(mongoose.Model, 'createCollection');

  await connectDatabase(mongod.getUri());
  expect(migrated).toHaveBeenCalledWith(expect.anything(), 'migration applied');
  expect(made).toHaveBeenCalledTimes(Object.keys(mongoose.models).length);
  expect(Math.min(...made.mock.invocationCallOrder)).toBeGreaterThan(
    Math.max(...migrated.mock.invocationCallOrder),
  );
  await disconnectDatabase();
  await mongod.stop();
});
