'use client';

import { useEffect } from 'react';
import { refresh } from './api';
import { mayBeSignedIn, signedOut, useAuth, watchOtherTabs } from './auth';

export function resume(): void {
  refresh().catch(() => useAuth.setState({ status: 'offline' }));
}

// a page that needs to know who is looking calls this. pages that don't, like a shared
// report, never touch the refresh cookie.
export function useSession() {
  const status = useAuth((s) => s.status);
  useEffect(() => {
    if (status !== 'loading') return;
    if (mayBeSignedIn()) resume();
    else signedOut();
  }, [status]);
  useEffect(watchOtherTabs, []);
  return status;
}
