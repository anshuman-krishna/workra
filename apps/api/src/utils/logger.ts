import pino from 'pino';
import { env, isProd } from '../config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime,
  ...(isProd ? {} : { transport: { target: 'pino-pretty', options: { ignore: 'pid,hostname' } } }),
});

// urls can carry secrets (share tokens, download signatures, search terms), so the log
// keeps the path and nothing after it.
export function loggablePath(url = ''): string {
  return url.split('?')[0].replace(/(\/shared\/)[^/]+/, '$1[token]');
}
