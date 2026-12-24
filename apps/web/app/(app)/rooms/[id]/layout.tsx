'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/button-class';
import { Loaded, PageHead } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { roomQuery } from '@/lib/queries';
import { useRoomUpdates } from '@/lib/realtime';
import { RoomContext } from '@/lib/room';

const TABS = ['tasks', 'time', 'files', 'calendar', 'chat', 'people', 'report'];

export default function RoomLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  const query = useQuery(roomQuery(id));
  useRoomUpdates(id);

  if (query.error instanceof ApiError && query.error.status === 403) return <NotYours />;

  const base = `/rooms/${id}`;
  return (
    <Loaded query={query}>
      {(room) => (
        <RoomContext value={room}>
          <h1>
            <Link href={base}>{room.name}</Link>
          </h1>
          {room.archived && <p className="mt-2 text-faded">archived. you can still read all of it and print reports.</p>}
          <nav
            aria-label="in this room"
            className="mb-10 mt-6 flex flex-wrap gap-x-6 border-b border-ink pb-1.5"
          >
            {['', ...TABS, ...(room.role === 'owner' ? ['settings'] : [])].map((tab) => {
              const href = tab ? `${base}/${tab}` : base;
              const here = path === href;
              return (
                <Link
                  key={tab}
                  href={href}
                  aria-current={here ? 'page' : undefined}
                  className={clsx('py-1', here ? 'font-medium' : 'text-faded hover:text-ink')}
                >
                  <span className={clsx(here && 'marked')}>{tab || 'overview'}</span>
                </Link>
              );
            })}
          </nav>
          {children}
        </RoomContext>
      )}
    </Loaded>
  );
}

const NotYours = () => (
  <div className="max-w-[60ch]">
    <PageHead title="not one of your rooms" />
    <p>the link is wrong, or its owner took you out of it.</p>
    <Link href="/rooms" className={buttonClass('line', 'mt-8')}>
      your rooms
    </Link>
  </div>
);
