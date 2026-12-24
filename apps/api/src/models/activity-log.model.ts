import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { ACTIVITY_TYPES, type ActivityType } from '@workra/shared';

export interface IActivityLog {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  roomId: Types.ObjectId;
  type: ActivityType;
  entityId: Types.ObjectId | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    type: { type: String, required: true, enum: ACTIVITY_TYPES },
    entityId: { type: Schema.Types.ObjectId, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activityLogSchema.index({ roomId: 1, createdAt: -1 });
activityLogSchema.index({ roomId: 1, type: 1, createdAt: -1 });

export type ActivityLogDoc = HydratedDocument<IActivityLog>;
export const ActivityLog = model<IActivityLog>('ActivityLog', activityLogSchema);
