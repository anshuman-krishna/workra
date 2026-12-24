import { randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

// the api on a throwaway database with the seeded workspace in it. everything is gone when
// the process stops.
const mongod = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongod.getUri('workra');
process.env.ACCESS_TOKEN_SECRET = randomBytes(32).toString('hex');
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), 'workra-demo-'));

const { connectDatabase } = await import('../src/db/connect.js');
const { DEMO, seed } = await import('./seed.js');
await connectDatabase();
await seed();
await import('../src/server.js');
console.log(`demo workspace ready. sign in as ${DEMO.email} with "${DEMO.password}"`);
