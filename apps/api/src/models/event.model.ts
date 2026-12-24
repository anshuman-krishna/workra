import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { EVENT_TYPES, type EventType } from '@workra/shared';

export interface IEvent {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  title: string;
  description: string | null;
  type: EventType;
  // a calendar day, stored as utc midnight. never shift it into a time zone.
  date: Date;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const eventSchema = new Schema<IEvent>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: null },
    type: { type: String, enum: EVENT_TYPES, required: true },
    date: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

eventSchema.index({ roomId: 1, date: 1 });

export type EventDoc = HydratedDocument<IEvent>;
export const EventModel = model<IEvent>('Event', eventSchema);
