'use client';

import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/lib/auth';
import { usePages } from '@/lib/hooks';
import { RealtimeProvider } from '@/lib/realtime';
import { resume, useSession } from '@/lib/session';
import { Clock } from './clock';
import { Palette } from './palette';
import { Button } from './ui';
import { Wordmark } from './wordmark';

const onMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export function Shell({ children }: { children: ReactNode }) {
  const status = useSession();
  const router = useRouter();
  const queries = useQueryClient();

  useEffect(() => {
    if (status !== 'out') return;
    // the next person on this computer shouldn't see a flash of the last one's rooms.
    queries.clear();
    const here = window.location.pathname + window.location.search;
    router.replace(here === '/today' ? '/login' : `/login?next=${encodeURIComponent(here)}`);
  }, [status, router, queries]);

  if (status === 'offline') {
    return (
      <main className="mx-auto max-w-md px-6 py-24">
        <h1>no answer from the server</h1>
        <p className="mb-6 mt-3 text-faded">
          you are probably still signed in. check the connection and try again.
        </p>
        <Button look="solid" onClick={resume}>
          try again
        </Button>
      </main>
    );
  }
  if (status !== 'in') return null;
  return (
    <RealtimeProvider>
      <Frame>{children}</Frame>
    </RealtimeProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const user = useAuth((s) => s.user);
  const pages = usePages();
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-20 bg-ink px-4 py-2 text-paper focus:not-sr-only focus:absolute focus:left-2 focus:top-2"
      >
        skip to the page
      </a>
      <header className="border-b border-rule">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 px-4 sm:h-16 sm:px-6">
          <Link href="/today" className="text-2xl leading-none max-sm:py-4" aria-label="workra, today">
            <Wordmark />
          </Link>
          <nav
            aria-label="pages"
            className={clsx(
              'flex gap-x-5 max-sm:order-last max-sm:w-full max-sm:pb-3 sm:gap-x-6',
              !pages && 'invisible',
            )}
          >
            {(pages ?? ['today']).map((page) => {
              const here = path === `/${page}` || path.startsWith(`/${page}/`);
              return (
                <Link
                  key={page}
                  href={`/${page}`}
                  aria-current={here ? 'page' : undefined}
                  className={clsx('py-1', here ? 'marked font-medium' : 'text-faded hover:text-ink')}
                >
                  {page}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-5">
            <button
              type="button"
              onClick={() => setSearching(true)}
              className="py-1 text-faded hover:text-ink"
            >
              search <kbd className="ml-1 font-sans text-sm max-sm:hidden">{onMac() ? 'cmd k' : 'ctrl k'}</kbd>
            </button>
            <Link
              href="/account"
              aria-current={path === '/account' ? 'page' : undefined}
              className={clsx(
                'max-w-40 truncate py-1',
                path === '/account' ? 'marked font-medium' : 'text-faded hover:text-ink',
              )}
            >
              {user?.displayName}
            </Link>
          </div>
        </div>
      </header>
      <div className="z-10 max-sm:sticky max-sm:bottom-0 max-sm:order-last sm:sticky sm:top-0">
        <Clock />
      </div>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12">
        {children}
      </main>
      {searching && <Palette onClose={() => setSearching(false)} />}
    </div>
  );
}
