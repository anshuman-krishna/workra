import {
  can,
  toSharedReport,
  type CreateShareInput,
  type NewReportShare,
  type ReportShare as PublicShare,
  type SharedReport,
} from '@workra/shared';
import { env } from '../config/env.js';
import { ReportShare, type IReportShare } from '../models/report-share.model.js';
import { notFound } from '../utils/errors.js';
import { randomToken, sha256 } from '../utils/tokens.js';
import { assertCan, toId } from './access.js';
import * as activityLog from './activity-log.service.js';
import { generateRoomReport } from './report.service.js';

function toPublicShare(share: IReportShare): PublicShare {
  return {
    id: String(share._id),
    from: share.from,
    to: share.to,
    person: share.report.person ?? null,
    includeAmounts: share.includeAmounts,
    createdAt: share.createdAt.toISOString(),
    expiresAt: share.expiresAt.toISOString(),
    lastViewedAt: share.lastViewedAt?.toISOString() ?? null,
    viewCount: share.viewCount,
  };
}

export async function createShare(
  userId: string,
  roomId: string,
  input: CreateShareInput,
): Promise<NewReportShare> {
  const role = await assertCan(userId, roomId, 'report.share');
  const { from, to, tz, userId: person, note, expiresInDays = 30 } = input;
  const includeAmounts = Boolean(input.includeAmounts) && can(role, 'money.read');
  const report = await generateRoomReport(userId, roomId, { from, to, tz, userId: person });

  const token = randomToken();
  const share = await ReportShare.create({
    roomId,
    createdBy: userId,
    tokenHash: sha256(token),
    from,
    to,
    includeAmounts,
    report: toSharedReport(report, { note, includeAmounts }),
    expiresAt: new Date(Date.now() + expiresInDays * 86_400_000),
  });
  void activityLog.record({
    userId,
    roomId,
    type: 'report_shared',
    entityId: share._id,
    metadata: { from, to },
  });
  // only the hash is stored, so this is the one time the link can be shown.
  return { ...toPublicShare(share), url: `${env.WEB_ORIGIN}/r/${token}` };
}

export async function listShares(userId: string, roomId: string): Promise<PublicShare[]> {
  await assertCan(userId, roomId, 'report.share');
  const shares = await ReportShare.find({ roomId, expiresAt: { $gt: new Date() } })
    .select('-report.sessions -report.completedTasks')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return shares.map(toPublicShare);
}

export async function revokeShare(
  userId: string,
  roomId: string,
  shareId: string,
): Promise<void> {
  await assertCan(userId, roomId, 'report.share');
  const { deletedCount } = await ReportShare.deleteOne({ _id: toId(shareId, 'link'), roomId });
  if (deletedCount === 0) throw notFound('link not found');
}

export async function openShare(token: string): Promise<SharedReport> {
  const share = await ReportShare.findOneAndUpdate(
    { tokenHash: sha256(token), expiresAt: { $gt: new Date() } },
    { $inc: { viewCount: 1 }, $set: { lastViewedAt: new Date() } },
  ).lean();
  if (!share) throw notFound('this link has expired or was turned off');
  return share.report;
}
