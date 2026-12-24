import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';

// the tests sign up hundreds of people and don't care how slow this is.
const COST = env.NODE_ENV === 'test' ? 4 : 12;

export const hashPassword = (plain: string) => bcrypt.hash(plain, COST);

// compared against when the account doesn't exist, so a wrong email takes as long as a
// wrong password.
const decoy = bcrypt.hashSync('no such account', COST);

export const verifyPassword = (plain: string, hash: string | undefined) =>
  bcrypt.compare(plain, hash ?? decoy).then((ok) => ok && hash !== undefined);
