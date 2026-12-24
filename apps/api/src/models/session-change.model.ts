import { Schema, model, type Types } from 'mongoose';
import type { SessionChange as PublicChange } from '@workra/shared';

// append only. a deleted entry leaves its last state behind here.
export interface ISessionChange {
  _id: Types.ObjectId;
  sessionId: Types.ObjectId;
  roomId: Types.ObjectId;
  by: Types.ObjectId;
  kind: PublicChange['kind'];
  changes: PublicChange['changes'];
  createdAt: Date;
}

const sessionChangeSchema = new Schema<ISessionChange>(
  {
    sessionId: { type: Schema.Types.ObjectId, ref: 'Session', required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['created', 'edited', 'deleted'], required: true },
    changes: { type: Schema.Types.Mixed, default: [] },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

sessionChangeSchema.index({ sessionId: 1, createdAt: 1 });

export const SessionChange = model<ISessionChange>('SessionChange', sessionChangeSchema);
