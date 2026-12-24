'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { mayBeSignedIn } from '@/lib/auth';
import { buttonClass } from './button-class';

const never = () => () => undefined;

export function Enter() {
  const known = useSyncExternalStore(never, mayBeSignedIn, () => false);
  return (
    <div className="flex flex-wrap gap-3">
      {known ? (
        <Link href="/today" className={buttonClass('solid')}>
          back to work
        </Link>
      ) : (
        <>
          <Link href="/signup" className={buttonClass('solid')}>
            create an account
          </Link>
          <Link href="/login" className={buttonClass()}>
            sign in
          </Link>
        </>
      )}
    </div>
  );
}
