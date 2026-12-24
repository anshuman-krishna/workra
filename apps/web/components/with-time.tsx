'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { meQuery, roomsQuery } from '@/lib/queries';
import { buttonClass } from './button-class';
import { FirstDay } from './first-day';
import { PageHead } from './ui';

// the timesheet and the year aren't in a client's menu, but an old link can still lead here.
export function WithTime({ children }: { children: ReactNode }) {
  const { data: me } = useQuery(meQuery);
  const { data: rooms } = useQuery(roomsQuery);
  if (me?.keepsTime !== false) return children;
  if (rooms?.length === 0) return <FirstDay />;
  return (
    <div className="max-w-[60ch]">
      <PageHead title="no hours of your own" />
      <p>
        you are a client here, so the hours are kept by the people who work for you. they are in
        your rooms, day by day under time and added up under report.
      </p>
      <Link href="/rooms" className={buttonClass('line', 'mt-8')}>
        rooms
      </Link>
    </div>
  );
}
