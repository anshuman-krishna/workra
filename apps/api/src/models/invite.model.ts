import { Schema, model, type Types } from 'mongoose';
import type { RoomRole } from '@workra/shared';

// an invite lets one person in, once, until it expires.
export interface IInvite {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  createdBy: Types.ObjectId;
  codeHash: string;
  role: RoomRole;
  usedBy: Types.ObjectId | null;
  expiresAt: Date;
  createdAt: Date;
}

const inviteSchema = new Schema<IInvite>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    codeHash: { type: String, required: true, unique: true },
    role: { type: String, enum: ['collaborator', 'client'], required: true },
    usedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Invite = model<IInvite>('Invite', inviteSchema);
