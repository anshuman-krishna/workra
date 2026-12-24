import { Types } from 'mongoose';
import type {
  ChangePasswordInput,
  Device,
  LoginInput,
  PublicUser,
  SignupInput,
  UpdateProfileInput,
} from '@workra/shared';
import { env } from '../config/env.js';
import { AuthSession } from '../models/auth-session.model.js';
import { User, type IUser } from '../models/user.model.js';
import { disconnectSessions } from '../realtime/emit.js';
import { badRequest, conflict, isDuplicateKey, notFound, unauthorized } from '../utils/errors.js';
import { signAccessToken } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { randomToken, readRefreshToken, signRefreshToken } from '../utils/tokens.js';

const DAY = 86_400_000;
const MAX_SESSION_AGE = 90 * DAY;
const REPEAT_WINDOW = 60_000;

interface AuthResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export function toPublicUser(user: IUser): PublicUser {
  return {
    id: String(user._id),
    name: user.name,
    displayName: user.displayName,
    email: user.email,
    role: user.role,
    billingDetails: user.billingDetails ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

async function openSession(user: IUser, userAgent: string | null): Promise<AuthResult> {
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * DAY);
  const session = await AuthSession.create({
    userId: user._id,
    rotatedAt: new Date(),
    expiresAt,
    userAgent: userAgent?.slice(0, 300) ?? null,
  });
  return {
    user: toPublicUser(user),
    accessToken: signAccessToken(String(user._id), String(session._id)),
    refreshToken: signRefreshToken(String(session._id), session.turn),
    refreshExpiresAt: expiresAt,
  };
}

export async function signup(input: SignupInput, userAgent: string | null = null) {
  try {
    const user = await User.create({
      name: input.name,
      displayName: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
    return await openSession(user, userAgent);
  } catch (err) {
    if (isDuplicateKey(err)) throw conflict('an account with this email already exists');
    throw err;
  }
}

export async function login(input: LoginInput, userAgent: string | null = null) {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  const ok = await verifyPassword(input.password, user?.passwordHash);
  if (!user || !ok) throw unauthorized('invalid email or password');
  return openSession(user, userAgent);
}

export async function refresh(token: string): Promise<AuthResult> {
  const presented = readRefreshToken(token);
  if (!presented) throw unauthorized('signed out');

  const now = Date.now();
  const session = await AuthSession.findById(presented.sessionId).lean();
  if (!session || session.expiresAt.getTime() <= now) throw unauthorized('signed out');
  const user = await User.findById(session.userId).lean();
  if (!user) throw unauthorized('signed out');

  const id = String(session._id);
  const expiresAt = new Date(
    Math.min(now + env.SESSION_TTL_DAYS * DAY, session.createdAt.getTime() + MAX_SESSION_AGE),
  );
  // the turn is part of the filter, so of two requests holding the same token only one can
  // move it on.
  const { modifiedCount } = await AuthSession.updateOne(
    { _id: session._id, turn: presented.turn },
    { $set: { rotatedAt: new Date(now), expiresAt }, $inc: { turn: 1 } },
  );
  if (modifiedCount === 0 && !(await justTraded(session._id, presented.turn, now))) {
    // this one was traded in a while ago. someone has a copy, and there is no telling which
    // side is the real one, so the sign-in ends for both.
    await revoke({ _id: session._id });
    throw unauthorized('signed out');
  }
  return {
    user: toPublicUser(user),
    accessToken: signAccessToken(String(user._id), id),
    refreshToken: signRefreshToken(id, presented.turn + 1),
    refreshExpiresAt: expiresAt,
  };
}

// two tabs waking up together, or a reload that threw the first answer away. asking again
// straight after gets the same answer again.
async function justTraded(id: Types.ObjectId, turn: number, now: number): Promise<boolean> {
  const current = await AuthSession.findById(id).lean();
  return current?.turn === turn + 1 && now - current.rotatedAt.getTime() < REPEAT_WINDOW;
}

async function revoke(filter: { _id: Types.ObjectId } | { userId: Types.ObjectId; _id?: object }) {
  const sessions = await AuthSession.find(filter).select('_id').lean();
  await AuthSession.deleteMany({ _id: { $in: sessions.map((s) => s._id) } });
  disconnectSessions(sessions.map((s) => String(s._id)));
}

export async function logout(token: string | undefined): Promise<void> {
  const presented = token ? readRefreshToken(token) : null;
  if (presented) await revoke({ _id: new Types.ObjectId(presented.sessionId) });
}

export async function getMe(userId: string): Promise<PublicUser> {
  const user = await User.findById(userId).lean();
  if (!user) throw notFound('user not found');
  return toPublicUser(user);
}

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<PublicUser> {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: input },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!user) throw notFound('user not found');
  return toPublicUser(user);
}

export async function changePassword(
  userId: string,
  currentSessionId: string,
  input: ChangePasswordInput,
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw notFound('user not found');
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw badRequest('your current password is not right');
  }
  user.passwordHash = await hashPassword(input.newPassword);
  await user.save();
  await signOutOthers(userId, currentSessionId);
}

// no mail goes out from here, so a forgotten password is a matter for whoever runs the
// server. only scripts/new-password.ts calls this.
export async function replacePassword(email: string): Promise<string> {
  const user = await User.findOne({ email: email.toLowerCase() }).select('_id').lean();
  if (!user) throw notFound(`no account for ${email}`);
  const password = randomToken().slice(0, 20);
  await User.updateOne(user, { $set: { passwordHash: await hashPassword(password) } });
  await revoke({ userId: user._id });
  return password;
}

export async function listDevices(userId: string, currentSessionId: string): Promise<Device[]> {
  const sessions = await AuthSession.find({ userId }).sort({ rotatedAt: -1 }).lean();
  return sessions.map((s) => ({
    id: String(s._id),
    userAgent: s.userAgent,
    createdAt: s.createdAt.toISOString(),
    lastUsedAt: s.rotatedAt.toISOString(),
    current: String(s._id) === currentSessionId,
  }));
}

export async function signOutOthers(userId: string, currentSessionId: string): Promise<void> {
  await revoke({
    userId: new Types.ObjectId(userId),
    _id: { $ne: new Types.ObjectId(currentSessionId) },
  });
}
