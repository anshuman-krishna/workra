import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import {
  createEventSchema,
  createInviteSchema,
  createMessageSchema,
  createRoomSchema,
  createShareSchema,
  createTaskSchema,
  dayRange,
  joinRoomSchema,
  listActivityQuerySchema,
  listEventsQuerySchema,
  listMessagesQuerySchema,
  listSessionsQuerySchema,
  listTasksQuerySchema,
  memberRoleSchema,
  reportPdfSchema,
  reportQuerySchema,
  toSharedReport,
  updateRoomSchema,
} from '@workra/shared';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/auth.js';
import {
  draftLimiter,
  exportLimiter,
  inviteLimiter,
  uploadLimiter,
  writeLimiter,
} from '../middlewares/limits.js';
import { renderReportPdf } from '../reports/pdf.js';
import { listRoomActivity } from '../services/activity-log.service.js';
import { getRoomCalendar } from '../services/calendar.service.js';
import { draftReportNote } from '../services/draft.service.js';
import * as events from '../services/event.service.js';
import { reportCsv } from '../services/export.service.js';
import * as files from '../services/file.service.js';
import * as messages from '../services/message.service.js';
import { generateRoomReport } from '../services/report.service.js';
import * as rooms from '../services/room.service.js';
import { getRoomHours, listRoomSessions } from '../services/session.service.js';
import * as shares from '../services/share.service.js';
import * as tasks from '../services/task.service.js';
import { badRequest } from '../utils/errors.js';
import { reportFilename, sendCsv, sendPdf } from '../utils/http.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.STORAGE_MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 1 },
  // browsers send the name as utf-8, multipart parsers assume latin-1.
  defParamCharset: 'utf8',
});

// runs before the body is read. without it anyone signed in could make the server hold
// 25 mb for a room they aren't in.
const mayUpload: RequestHandler<{ id: string }> = async (req, _res, next) => {
  await files.assertCanUpload(req.userId, req.params.id);
  next();
};

export const roomRoutes = Router();

roomRoutes.use(requireAuth);

roomRoutes.get('/', async (req, res) => {
  res.json({ rooms: await rooms.listUserRooms(req.userId) });
});

roomRoutes.post('/', writeLimiter, async (req, res) => {
  const { name } = createRoomSchema.parse(req.body);
  res.status(201).json({ room: await rooms.createRoom(req.userId, name) });
});

roomRoutes.post('/join/preview', inviteLimiter, async (req, res) => {
  const { code } = joinRoomSchema.parse(req.body);
  res.json({ invite: await rooms.previewInvite(code) });
});

roomRoutes.post('/join', inviteLimiter, async (req, res) => {
  const { code } = joinRoomSchema.parse(req.body);
  res.json({ room: await rooms.joinRoom(req.userId, code) });
});

roomRoutes.get('/:id', async (req, res) => {
  res.json({ room: await rooms.getRoom(req.userId, req.params.id) });
});

roomRoutes.patch('/:id', writeLimiter, async (req, res) => {
  const input = updateRoomSchema.parse(req.body);
  res.json({ room: await rooms.updateRoom(req.userId, req.params.id, input) });
});

roomRoutes.get('/:id/members', async (req, res) => {
  res.json({ members: await rooms.listRoomMembers(req.userId, req.params.id) });
});

roomRoutes.patch('/:id/members/:memberId', writeLimiter, async (req, res) => {
  const { role } = memberRoleSchema.parse(req.body);
  await rooms.setMemberRole(req.userId, req.params.id, req.params.memberId, role);
  res.status(204).end();
});

roomRoutes.delete('/:id/members/:memberId', writeLimiter, async (req, res) => {
  await rooms.removeMember(req.userId, req.params.id, req.params.memberId);
  res.status(204).end();
});

roomRoutes.post('/:id/leave', writeLimiter, async (req, res) => {
  await rooms.leaveRoom(req.userId, req.params.id);
  res.status(204).end();
});

roomRoutes.get('/:id/invites', async (req, res) => {
  res.json({ invites: await rooms.listInvites(req.userId, req.params.id) });
});

roomRoutes.post('/:id/invites', writeLimiter, async (req, res) => {
  const input = createInviteSchema.parse(req.body ?? {});
  res.status(201).json({ invite: await rooms.createInvite(req.userId, req.params.id, input) });
});

roomRoutes.delete('/:id/invites/:inviteId', writeLimiter, async (req, res) => {
  await rooms.revokeInvite(req.userId, req.params.id, req.params.inviteId);
  res.status(204).end();
});

roomRoutes.get('/:id/sessions', async (req, res) => {
  const query = listSessionsQuerySchema.parse(req.query);
  res.json({ sessions: await listRoomSessions(req.userId, req.params.id, query) });
});

roomRoutes.get('/:id/hours', async (req, res) => {
  res.json({ hours: await getRoomHours(req.userId, req.params.id) });
});

roomRoutes.get('/:id/tasks', async (req, res) => {
  const query = listTasksQuerySchema.parse(req.query);
  res.json({ tasks: await tasks.listTasks(req.userId, req.params.id, query) });
});

roomRoutes.post('/:id/tasks', writeLimiter, async (req, res) => {
  const input = createTaskSchema.parse(req.body);
  res.status(201).json({ task: await tasks.createTask(req.userId, req.params.id, input) });
});

roomRoutes.get('/:id/files', async (req, res) => {
  res.json({ files: await files.listFiles(req.userId, req.params.id) });
});

roomRoutes.post('/:id/files', uploadLimiter, mayUpload, upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('no file uploaded');
  const { originalname: name, buffer } = req.file;
  const file = await files.uploadFile(req.userId, req.params.id, { name, buffer });
  res.status(201).json({ file });
});

roomRoutes.get('/:id/activity', async (req, res) => {
  const query = listActivityQuerySchema.parse(req.query);
  res.json({ activity: await listRoomActivity(req.userId, req.params.id, query) });
});

roomRoutes.get('/:id/messages', async (req, res) => {
  const query = listMessagesQuerySchema.parse(req.query);
  res.json({ messages: await messages.listMessages(req.userId, req.params.id, query) });
});

roomRoutes.post('/:id/messages', writeLimiter, async (req, res) => {
  const input = createMessageSchema.parse(req.body);
  res.status(201).json({ message: await messages.sendMessage(req.userId, req.params.id, input) });
});

roomRoutes.get('/:id/events', async (req, res) => {
  const query = listEventsQuerySchema.parse(req.query);
  res.json({ events: await events.listEvents(req.userId, req.params.id, query) });
});

roomRoutes.post('/:id/events', writeLimiter, async (req, res) => {
  const input = createEventSchema.parse(req.body);
  res.status(201).json({ event: await events.createEvent(req.userId, req.params.id, input) });
});

roomRoutes.get('/:id/calendar', async (req, res) => {
  res.json(await getRoomCalendar(req.userId, req.params.id, dayRange(62).parse(req.query)));
});

roomRoutes.get('/:id/report', async (req, res) => {
  const query = reportQuerySchema.parse(req.query);
  res.json({ report: await generateRoomReport(req.userId, req.params.id, query) });
});

roomRoutes.get('/:id/report.csv', exportLimiter, async (req, res) => {
  const query = reportQuerySchema.parse(req.query);
  const report = await generateRoomReport(req.userId, req.params.id, query);
  sendCsv(res, reportFilename(report.room.name, report.range), reportCsv(report));
});

roomRoutes.post('/:id/report/pdf', exportLimiter, async (req, res) => {
  const { note, ...query } = reportPdfSchema.parse(req.body);
  const report = await generateRoomReport(req.userId, req.params.id, query);
  sendPdf(
    res,
    reportFilename(report.room.name, report.range),
    renderReportPdf(toSharedReport(report, { note, includeAmounts: true })),
  );
});

roomRoutes.post('/:id/report/draft', draftLimiter, async (req, res) => {
  const query = reportQuerySchema.parse(req.body);
  res.json({ text: await draftReportNote(req.userId, req.params.id, query) });
});

roomRoutes.get('/:id/shares', async (req, res) => {
  res.json({ shares: await shares.listShares(req.userId, req.params.id) });
});

roomRoutes.post('/:id/shares', writeLimiter, async (req, res) => {
  const input = createShareSchema.parse(req.body);
  res.status(201).json({ share: await shares.createShare(req.userId, req.params.id, input) });
});

roomRoutes.delete('/:id/shares/:shareId', writeLimiter, async (req, res) => {
  await shares.revokeShare(req.userId, req.params.id, req.params.shareId);
  res.status(204).end();
});
