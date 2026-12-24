import type { Types } from 'mongoose';
import type { PublicMember } from '@workra/shared';
import { User } from '../models/user.model.js';

type Id = Types.ObjectId | string | null | undefined;

// one query for every person mentioned in a list, then lookups by id.
export async function loadPeople(ids: Id[]): Promise<(id: Id) => PublicMember> {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  const users = await User.find({ _id: { $in: unique } }).select('displayName').lean();
  const byId = new Map(users.map((u) => [String(u._id), u.displayName]));
  return (id) => ({ id: String(id), displayName: byId.get(String(id)) ?? 'former member' });
}
