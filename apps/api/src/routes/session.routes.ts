import { Router } from 'express';
import {
  createEntrySchema,
  startSessionSchema,
  stopSessionSchema,
  updateEntrySchema,
} from '@workra/shared';
import { requireAuth } from '../middlewares/auth.js';
import { draftLimiter, writeLimiter } from '../middlewares/limits.js';
import { draftSessionSummary } from '../services/draft.service.js';
import * as sessions from '../services/session.service.js';

export const sessionRoutes = Router();

sessionRoutes.use(requireAuth);

sessionRoutes.get('/active', async (req, res) => {
  // the browser counts from the server's clock, not its own.
  res.json({
    session: await sessions.getActiveSession(req.userId),
    serverTime: new Date().toISOString(),
  });
});

sessionRoutes.post('/start', writeLimiter, async (req, res) => {
  const { roomId, ...input } = startSessionSchema.parse(req.body);
  res.status(201).json({ session: await sessions.startSession(req.userId, roomId, input) });
});

sessionRoutes.post('/stop', writeLimiter, async (req, res) => {
  const { summary, endTime } = stopSessionSchema.parse(req.body ?? {});
  res.json({ session: await sessions.stopSession(req.userId, summary, endTime) });
});

sessionRoutes.post('/active/draft', draftLimiter, async (req, res) => {
  res.json({ text: await draftSessionSummary(req.userId) });
});

sessionRoutes.post('/', writeLimiter, async (req, res) => {
  const input = createEntrySchema.parse(req.body);
  res.status(201).json({ session: await sessions.createEntry(req.userId, input) });
});

sessionRoutes.patch('/:id', writeLimiter, async (req, res) => {
  const input = updateEntrySchema.parse(req.body);
  res.json({ session: await sessions.updateEntry(req.userId, req.params.id, input) });
});

sessionRoutes.delete('/:id', writeLimiter, async (req, res) => {
  await sessions.deleteEntry(req.userId, req.params.id);
  res.status(204).end();
});

sessionRoutes.get('/:id/changes', async (req, res) => {
  res.json({ changes: await sessions.listChanges(req.userId, req.params.id) });
});
