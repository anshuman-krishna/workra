import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

// runs a command on a throwaway database with the seeded workspace in it, and cleans up
// after it: tsx scripts/demo.ts npm start
const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('usage: tsx scripts/demo.ts <command to run>');
  process.exit(1);
}

const mongod = await MongoMemoryServer.create();
const uploads = mkdtempSync(path.join(tmpdir(), 'workra-demo-'));
process.env.MONGODB_URI = mongod.getUri('workra');
process.env.ACCESS_TOKEN_SECRET = randomBytes(32).toString('hex');
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = uploads;

const { connectDatabase, disconnectDatabase } = await import('../src/db/connect.js');
const { DEMO, seed } = await import('./seed.js');
await connectDatabase();
await seed();
await disconnectDatabase();
console.log(`sign in as ${DEMO.email} with "${DEMO.password}"`);
console.log(`the database is ${process.env.MONGODB_URI} until this stops`);

const child = spawn(command, args, { stdio: 'inherit' });
// ctrl c reaches the child by itself, a kill only gets as far as this process.
process.on('SIGINT', () => undefined);
process.on('SIGTERM', () => child.kill('SIGTERM'));
child.on('error', (err) => {
  console.error(err.message);
  process.exitCode = 1;
});
child.on('close', (code) => {
  process.exitCode ||= code ?? 0;
  rmSync(uploads, { recursive: true, force: true });
  void mongod.stop();
});
