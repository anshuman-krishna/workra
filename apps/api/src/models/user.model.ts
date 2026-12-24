import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface IUser {
  _id: Types.ObjectId;
  // `name` goes on reports and statements, `displayName` is what rooms see.
  name: string;
  displayName: string;
  email: string;
  passwordHash: string;
  role: 'user' | 'admin';
  billingDetails: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    displayName: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    billingDetails: { type: String, default: null, maxlength: 1000 },
  },
  { timestamps: true },
);

export type UserDoc = HydratedDocument<IUser>;
export const User = model<IUser>('User', userSchema);
