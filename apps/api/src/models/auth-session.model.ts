import { Schema, model, type Types } from 'mongoose';

// one row per signed-in browser. the refresh token is `<_id>.<secret>` and only the hash of
// the secret is stored. deleting the row signs that browser out.
export interface IAuthSession {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  previousHash: string | null;
  rotatedAt: Date;
  expiresAt: Date;
  userAgent: string | null;
  createdAt: Date;
}

const authSessionSchema = new Schema<IAuthSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true },
    previousHash: { type: String, default: null },
    rotatedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    userAgent: { type: String, default: null, maxlength: 300 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AuthSession = model<IAuthSession>('AuthSession', authSessionSchema);
