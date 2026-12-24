import type { PublicUser } from '@workra/shared';
import { create } from 'zustand';

// the access token only ever lives here, in memory. the refresh cookie is out of reach of
// scripts, so a reload asks the api for a new token.
interface Auth {
  status: 'loading' | 'in' | 'out' | 'offline';
  user: PublicUser | null;
  token: string | null;
}

export const useAuth = create<Auth>(() => ({ status: 'loading', user: null, token: null }));

// not a secret, only a note that this browser has a session worth asking the api about. it
// also tells the other tabs when you sign out in one of them.
const NOTE = 'workra.signed-in';

export const mayBeSignedIn = () => localStorage.getItem(NOTE) !== null;

export function signedIn(user: PublicUser, token: string): void {
  localStorage.setItem(NOTE, 'yes');
  useAuth.setState({ status: 'in', user, token });
}

export function signedOut(): void {
  localStorage.removeItem(NOTE);
  useAuth.setState({ status: 'out', user: null, token: null });
}

export function watchOtherTabs(): () => void {
  const onStorage = (e: StorageEvent) => {
    const gone = e.key === NOTE ? e.newValue === null : e.key === null;
    if (gone && useAuth.getState().status === 'in') signedOut();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
