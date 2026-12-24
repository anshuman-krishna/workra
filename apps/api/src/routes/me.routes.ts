import { Router } from 'express';
import { z } from 'zod';
import {
  changePasswordSchema,
  dayRange,
  searchQuerySchema,
  timeZone,
  updateProfileSchema,
} from '@workra/shared';
import { requireAuth } from '../middlewares/auth.js';
import { exportLimiter, passwordLimiter, writeLimiter } from '../middlewares/limits.js';
import { keepsTime } from '../services/access.js';
import * as auth from '../services/auth.service.js';
import { getMyCalendar, getToday } from '../services/calendar.service.js';
import { draftingEnabled } from '../services/draft.service.js';
import { timesheetCsv } from '../services/export.service.js';
import { search } from '../services/search.service.js';
import { getTimesheet } from '../services/session.service.js';
import { sendCsv } from '../utils/http.js';

export const meRoutes = Router();

meRoutes.use(requireAuth);

meRoutes.get('/', async (req, res) => {
  const [user, keeps] = await Promise.all([auth.getMe(req.userId), keepsTime(req.userId)]);
  res.json({ user, drafting: draftingEnabled, keepsTime: keeps });
});

meRoutes.patch('/', writeLimiter, async (req, res) => {
  const input = updateProfileSchema.parse(req.body);
  res.json({ user: await auth.updateProfile(req.userId, input) });
});

meRoutes.post('/password', passwordLimiter, async (req, res) => {
  const input = changePasswordSchema.parse(req.body);
  await auth.changePassword(req.userId, req.authSessionId, input);
  res.status(204).end();
});

meRoutes.get('/devices', async (req, res) => {
  res.json({ devices: await auth.listDevices(req.userId, req.authSessionId) });
});

meRoutes.post('/devices/sign-out-others', writeLimiter, async (req, res) => {
  await auth.signOutOthers(req.userId, req.authSessionId);
  res.status(204).end();
});

meRoutes.get('/today', async (req, res) => {
  const { tz } = z.object({ tz: timeZone.default('UTC') }).parse(req.query);
  res.json(await getToday(req.userId, tz));
});

meRoutes.get('/calendar', async (req, res) => {
  res.json({ days: await getMyCalendar(req.userId, dayRange(400).parse(req.query)) });
});

meRoutes.get('/timesheet', async (req, res) => {
  res.json(await getTimesheet(req.userId, dayRange(31).parse(req.query)));
});

meRoutes.get('/timesheet.csv', exportLimiter, async (req, res) => {
  const range = dayRange(366).parse(req.query);
  sendCsv(res, `timesheet-${range.from}-to-${range.to}`, await timesheetCsv(req.userId, range));
});

meRoutes.get('/search', async (req, res) => {
  const { q } = searchQuerySchema.parse(req.query);
  res.json({ results: await search(req.userId, q) });
});
