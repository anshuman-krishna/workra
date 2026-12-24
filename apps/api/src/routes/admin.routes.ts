import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middlewares/auth.js';
import * as admin from '../services/admin.service.js';

const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(100_000).default(1) });

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get('/stats', async (_req, res) => {
  res.json({ stats: await admin.getStats() });
});

adminRoutes.get('/users', async (req, res) => {
  res.json(await admin.listUsers(pageQuery.parse(req.query).page));
});

adminRoutes.get('/rooms', async (req, res) => {
  res.json(await admin.listRooms(pageQuery.parse(req.query).page));
});
