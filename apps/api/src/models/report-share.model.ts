import { Schema, model, type Types } from 'mongoose';
import type { SharedReport } from '@workra/shared';

export interface IReportShare {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  createdBy: Types.ObjectId;
  tokenHash: string;
  from: string;
  to: string;
  includeAmounts: boolean;
  // frozen when the link is made. editing time afterwards must not change what a client was
  // already shown.
  report: SharedReport;
  expiresAt: Date;
  lastViewedAt: Date | null;
  viewCount: number;
  createdAt: Date;
}

const reportShareSchema = new Schema<IReportShare>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    includeAmounts: { type: Boolean, required: true },
    report: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true },
    lastViewedAt: { type: Date, default: null },
    viewCount: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

reportShareSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ReportShare = model<IReportShare>('ReportShare', reportShareSchema);
