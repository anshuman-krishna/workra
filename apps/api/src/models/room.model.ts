import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { CURRENCIES, type Currency } from '@workra/shared';

export interface IRoom {
  _id: Types.ObjectId;
  name: string;
  ownerId: Types.ObjectId;
  archivedAt: Date | null;
  // smallest currency unit per hour. applies to entries that don't carry their own rate.
  hourlyRate: number | null;
  currency: Currency;
  taxPercent: number | null;
  clientDetails: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const roomSchema = new Schema<IRoom>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    archivedAt: { type: Date, default: null },
    hourlyRate: { type: Number, default: null, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'EUR' },
    taxPercent: { type: Number, default: null, min: 0, max: 50 },
    clientDetails: { type: String, default: null, maxlength: 1000 },
  },
  { timestamps: true },
);

export type RoomDoc = HydratedDocument<IRoom>;
export const Room = model<IRoom>('Room', roomSchema);
