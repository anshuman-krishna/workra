import { inWords } from '@workra/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { ZodError, z } from 'zod';
import { AppError } from '../utils/errors.js';
import { counters } from '../utils/counters.js';
import { logger } from '../utils/logger.js';

z.config({ customError: inWords });

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'route not found' } });
};

function describe(err: unknown): AppError | null {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const [first] = err.issues;
    const { fieldErrors } = z.flattenError(err);
    return new AppError(400, 'validation_error', first?.message ?? 'invalid request', fieldErrors);
  }
  if (err instanceof MulterError) {
    return err.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, 'too_large', 'that file is too large')
      : new AppError(400, 'bad_request', 'send one file, in a field called "file"');
  }
  // express and body-parser mark client mistakes with a 4xx status: bad json, oversized
  // bodies, undecodable urls.
  const status = (err as { status?: unknown })?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError(status, 'bad_request', 'could not read the request');
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const known = describe(err);
  if (known) {
    const { status, code, message, details } = known;
    res.status(status).json({ error: { code, message, details } });
    return;
  }
  counters.errors += 1;
  logger.error({ err }, 'unhandled error');
  res.status(500).json({ error: { code: 'internal_error', message: 'something went wrong' } });
};
