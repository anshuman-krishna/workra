import { Schema, model, type Types } from 'mongoose';

// one row per signed-in browser. the refresh token names the row and a turn, and is only
// good while the row is on that turn. deleting the row signs that browser out.
export interface IAuthSession {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  turn: number;
  rotatedAt: Date;
  expiresAt: Date;
  userAgent: string | null;
  createdAt: Date;
}

const authSessionSchema = new Schema<IAuthSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    turn: { type: Number, default: 0 },
    rotatedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSession = model<IAuthSession>('AuthSession', authSessionSchema);
