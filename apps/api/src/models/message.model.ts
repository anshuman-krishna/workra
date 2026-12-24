import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IMessage {
  _id: Types.ObjectId;
  roomId: Types.ObjectId;
  senderId: Types.ObjectId;
  content: string;
  attachmentFileIds: Types.ObjectId[];
  deletedAt: Date | null;
  createdAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    roomId: { type: Schema.Types.ObjectId, ref: 'Room', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, trim: true, maxlength: 4000 },
    attachmentFileIds: { type: [{ type: Schema.Types.ObjectId, ref: 'File' }], default: [] },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

messageSchema.index({ roomId: 1, deletedAt: 1, createdAt: -1 });

export type MessageDoc = HydratedDocument<IMessage>;
export const Message = model<IMessage>('Message', messageSchema);
