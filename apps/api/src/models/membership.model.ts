import { Schema, model, type Types } from 'mongoose';
import { ROOM_ROLES, type RoomRole } from '@workra/shared';

export interface IMembership {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  roomId: Types.ObjectId;
  role: RoomRole;
  joinedAt: Date;
}

const membershipSchema = new Schema<IMembership>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    role: { type: String, enum: ROOM_ROLES, required: true, default: 'collaborator' },
    joinedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true },
);

membershipSchema.index({ userId: 1, roomId: 1 }, { unique: true });

export const Membership = model<IMembership>('Membership', membershipSchema);
