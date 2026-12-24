import { Schema, model } from 'mongoose';

// how many model calls were made on a given day, per user and for the whole install. kept
// in the database so a restart doesn't hand everyone a fresh allowance.
export interface IDraftUsage {
  _id: string;
  count: number;
  expiresAt: Date;
}

const draftUsageSchema = new Schema<IDraftUsage>({
  _id: { type: String, required: true },
  count: { type: Number, required: true, default: 0 },
  expiresAt: { type: Date, required: true },
});

draftUsageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const DraftUsage = model<IDraftUsage>('DraftUsage', draftUsageSchema);
