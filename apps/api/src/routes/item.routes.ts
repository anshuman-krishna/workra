import { Router } from 'express';
import { updateTaskSchema } from '@workra/shared';
import { requireAuth } from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/limits.js';
import { deleteEvent } from '../services/event.service.js';
import * as files from '../services/file.service.js';
import { deleteMessage } from '../services/message.service.js';
import { listSessionsForTask } from '../services/session.service.js';
import * as tasks from '../services/task.service.js';

// things addressed by their own id. the services look up which room they belong to and
// check membership there.
export const itemRoutes = Router();

itemRoutes.use(['/tasks', '/files', '/messages', '/events'], requireAuth);

itemRoutes.get('/tasks/:id', async (req, res) => {
  res.json({ task: await tasks.getTask(req.userId, req.params.id) });
});

itemRoutes.patch('/tasks/:id', writeLimiter, async (req, res) => {
  const input = updateTaskSchema.parse(req.body);
  res.json({ task: await tasks.updateTask(req.userId, req.params.id, input) });
});

itemRoutes.delete('/tasks/:id', writeLimiter, async (req, res) => {
  await tasks.deleteTask(req.userId, req.params.id);
  res.status(204).end();
});

itemRoutes.get('/tasks/:id/sessions', async (req, res) => {
  res.json({ sessions: await listSessionsForTask(req.userId, req.params.id) });
});

itemRoutes.get('/files/:id', async (req, res) => {
  res.json({ file: await files.getFileWithUrl(req.userId, req.params.id) });
});

itemRoutes.get('/files/:id/versions', async (req, res) => {
  res.json({ versions: await files.listFileVersions(req.userId, req.params.id) });
});

itemRoutes.delete('/files/:id', writeLimiter, async (req, res) => {
  await files.deleteFile(req.userId, req.params.id);
  res.status(204).end();
});

itemRoutes.delete('/messages/:id', writeLimiter, async (req, res) => {
  await deleteMessage(req.userId, req.params.id);
  res.status(204).end();
});

itemRoutes.delete('/events/:id', writeLimiter, async (req, res) => {
  await deleteEvent(req.userId, req.params.id);
  res.status(204).end();
});
