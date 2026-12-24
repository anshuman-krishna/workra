import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connect.js';
import { initRealtime, shutdownRealtime } from './realtime/io.js';
import { settled } from './services/activity-log.service.js';
import { logger } from './utils/logger.js';

await connectDatabase();

const server = createServer(createApp());
initRealtime(server);
server.listen(env.PORT, () => logger.info(`api on port ${env.PORT}`));

let stopping = false;
async function stop(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'shutting down');
  // closing socket.io also closes the http server under it.
  await shutdownRealtime();
  await settled();
  await disconnectDatabase();
  process.exit(0);
}
process.on('SIGINT', () => void stop('SIGINT'));
process.on('SIGTERM', () => void stop('SIGTERM'));
