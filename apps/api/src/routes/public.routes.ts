import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { sharedLimiter } from '../middlewares/limits.js';
import { renderReportPdf } from '../reports/pdf.js';
import { openShare } from '../services/share.service.js';
import { localRoot, verifyLocalLink } from '../storage/local.adapter.js';
import { notFound } from '../utils/errors.js';
import { attachment, reportFilename, sendPdf } from '../utils/http.js';

// everything reachable without signing in, apart from the auth routes.
export const publicRoutes = Router();

publicRoutes.get('/health', (_req, res) => {
  const up = mongoose.connection.readyState === mongoose.ConnectionStates.connected;
  res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'degraded' });
});

publicRoutes.use('/shared', sharedLimiter, (_req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

publicRoutes.get('/shared/:token', async (req, res) => {
  res.json({ report: await openShare(req.params.token) });
});

publicRoutes.get('/shared/:token/pdf', async (req, res) => {
  const report = await openShare(req.params.token);
  sendPdf(res, reportFilename(report.roomName, report.range), renderReportPdf(report));
});

const linkQuery = z.object({
  name: z.string().max(255),
  exp: z.coerce.number().int(),
  sig: z.string().max(128),
});

// the local driver's stand-in for a presigned bucket url.
publicRoutes.get('/files/local/:key', (req, res, next) => {
  const { key } = req.params;
  const query = linkQuery.safeParse(req.query);
  if (!query.success || !verifyLocalLink(key, query.data.name, query.data.exp, query.data.sig)) {
    throw notFound('this download link has expired');
  }
  res.set({
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': attachment(query.data.name),
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });
  res.sendFile(key, { root: localRoot, cacheControl: false }, (err) => {
    if (err && !res.headersSent) next(notFound('file not found'));
  });
});
