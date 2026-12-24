import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface ISession {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  roomId: Types.ObjectId;
  startTime: Date;
  endTime: Date | null;
  duration: number | null;
  intent: string;
  summary: string | null;
  linkedTaskId: Types.ObjectId | null;
  billable: boolean;
  // the room's rate when the work was done. null on entries logged before a rate was set,
  // which bill at whatever the room charges now.
  rate: number | null;
  source: 'timer' | 'manual';
  editedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date, default: null },
    duration: { type: Number, default: null },
    intent: { type: String, required: true, trim: true, maxlength: 200 },
    summary: { type: String, default: null, trim: true, maxlength: 1000 },
    linkedTaskId: { type: Schema.Types.ObjectId, ref: 'Task', default: null, index: true },
    billable: { type: Boolean, default: true },
    rate: { type: Number, default: null },
    source: { type: String, enum: ['timer', 'manual'], default: 'timer' },
    editedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

sessionSchema.index({ roomId: 1, startTime: -1 });
sessionSchema.index({ userId: 1, startTime: 1 });
// one running timer per person, enforced by the database rather than by a read first.
sessionSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { endTime: null } },
);

export type SessionDoc = HydratedDocument<ISession>;
export const Session = model<ISession>('Session', sessionSchema);
