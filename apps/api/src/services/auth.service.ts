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
import { randomToken, safeEqual, sha256 } from '../utils/tokens.js';

const DAY = 86_400_000;
const MAX_SESSION_AGE = 90 * DAY;
// two tabs waking up together both send the old cookie. the slower one gets this long.
const ROTATION_GRACE = 10_000;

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
  const secret = randomToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * DAY);
  const session = await AuthSession.create({
    userId: user._id,
    tokenHash: sha256(secret),
    rotatedAt: new Date(),
    expiresAt,
    userAgent: userAgent?.slice(0, 300) ?? null,
  });
  return {
    user: toPublicUser(user),
    accessToken: signAccessToken(String(user._id), String(session._id)),
    refreshToken: `${String(session._id)}.${secret}`,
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

function splitToken(token: string): { sessionId: string; hash: string } | null {
  const [sessionId, secret, ...rest] = token.split('.');
  if (!secret || rest.length > 0 || !Types.ObjectId.isValid(sessionId)) return null;
  return { sessionId, hash: sha256(secret) };
}

type RefreshResult = Omit<AuthResult, 'refreshToken' | 'refreshExpiresAt'> &
  Partial<Pick<AuthResult, 'refreshToken' | 'refreshExpiresAt'>>;

export async function refresh(token: string): Promise<RefreshResult> {
  const presented = splitToken(token);
  if (!presented) throw unauthorized('invalid refresh token');

  const now = Date.now();
  const session = await AuthSession.findById(presented.sessionId).lean();
  if (!session || session.expiresAt.getTime() <= now) throw unauthorized('signed out');
  const user = await User.findById(session.userId).lean();
  if (!user) throw unauthorized('signed out');

  const accessToken = signAccessToken(String(user._id), String(session._id));
  const secret = randomToken();
  const expiresAt = new Date(
    Math.min(now + env.SESSION_TTL_DAYS * DAY, session.createdAt.getTime() + MAX_SESSION_AGE),
  );

  // the old hash is part of the filter, so of two requests holding the same token only one
  // can rotate it.
  const { modifiedCount } = await AuthSession.updateOne(
    { _id: session._id, tokenHash: presented.hash },
    {
      $set: {
        tokenHash: sha256(secret),
        previousHash: presented.hash,
        rotatedAt: new Date(now),
        expiresAt,
      },
    },
  );
  if (modifiedCount === 1) {
    return {
      user: toPublicUser(user),
      accessToken,
      refreshToken: `${String(session._id)}.${secret}`,
      refreshExpiresAt: expiresAt,
    };
  }

  const current = await AuthSession.findById(session._id).lean();
  const lostTheRace =
    current?.previousHash &&
    safeEqual(current.previousHash, presented.hash) &&
    now - current.rotatedAt.getTime() < ROTATION_GRACE;
  if (lostTheRace) {
    // the winning tab already put the new cookie in the jar, so this one only needs an
    // access token.
    return { user: toPublicUser(user), accessToken };
  }

  // a token that was already traded in. someone has a copy, and there is no telling which
  // side is the real one, so this sign-in ends for both.
  await revoke({ _id: session._id });
  throw unauthorized('signed out');
}

async function revoke(filter: { _id: Types.ObjectId } | { userId: Types.ObjectId; _id?: object }) {
  const sessions = await AuthSession.find(filter).select('_id').lean();
  await AuthSession.deleteMany({ _id: { $in: sessions.map((s) => s._id) } });
  disconnectSessions(sessions.map((s) => String(s._id)));
}

export async function logout(token: string | undefined): Promise<void> {
  const presented = token ? splitToken(token) : null;
  if (!presented) return;
  const session = await AuthSession.findById(presented.sessionId).lean();
  if (!session) return;
  const matches = [session.tokenHash, session.previousHash].some(
    (hash) => hash !== null && safeEqual(hash, presented.hash),
  );
  if (matches) await revoke({ _id: session._id });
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
