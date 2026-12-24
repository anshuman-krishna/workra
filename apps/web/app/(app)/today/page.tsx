'use client';

import { useQuery } from '@tanstack/react-query';
import type { PublicSession, TodayResponse } from '@workra/shared';
import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { EntryDialog } from '@/components/entry-dialog';
import { EntryList } from '@/components/entry-list';
import { buttonClass } from '@/components/button-class';
import { Button, Empty, Loaded, PageHead, Section } from '@/components/ui';
import { formatDuration, longDay, relativeDay, today, weekday } from '@/lib/format';
import { roomsQuery, todayQuery } from '@/lib/queries';

export default function TodayPage() {
  const query = useQuery(todayQuery);
  const { data: rooms } = useQuery(roomsQuery);
  const [open, setOpen] = useState<PublicSession | 'new'>();

  if (rooms?.length === 0) return <FirstDay />;
  return (
    <>
      <PageHead title={longDay(query.data?.date ?? today())} lead={query.data?.sentence}>
        <Button onClick={() => setOpen('new')}>add time by hand</Button>
      </PageHead>
      <Loaded query={query}>
        {(data) => (
          <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[1fr_20rem]">
            <div className="space-y-12">
              <Section title="the log">
                {data.entries.length === 0 ? (
                  <Empty>nothing yet. write what you are about to do in the bar above and start.</Empty>
                ) : (
                  <EntryList
                    entries={data.entries}
                    onOpen={(e) => (e.endTime ? () => setOpen(e) : undefined)}
                  />
                )}
              </Section>
              {data.completedTasks.length > 0 && (
                <Section title="finished today">
                  <ul>
                    {data.completedTasks.map((t) => (
                      <li key={t.id} className="flex justify-between gap-4 border-b border-rule py-3">
                        <Link href={`/rooms/${t.roomId}/tasks#task-${t.id}`} className="hover:underline">
                          {t.title}
                        </Link>
                        <span className="text-sm leading-6 text-faded">{t.roomName}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
              <Upcoming items={data.upcoming} />
            </div>
            <div className="max-lg:order-first">
              <Week data={data} />
            </div>
          </div>
        )}
      </Loaded>
      {open && (
        <EntryDialog entry={open === 'new' ? undefined : open} onClose={() => setOpen(undefined)} />
      )}
    </>
  );
}

function Week({ data }: { data: TodayResponse }) {
  const total = data.week.reduce((sum, d) => sum + d.totalDuration, 0);
  const most = Math.max(...data.week.map((d) => d.totalDuration), 1);
  return (
    <Section title="this week">
      <table className="figures w-full">
        <tbody>
          {data.week.map((d) => (
            <tr key={d.date}>
              <th scope="row" className="w-14 py-1 text-left font-normal">
                <span className={clsx(d.date === data.date && 'marked font-medium')}>
                  {weekday(d.date).toLowerCase()}
                </span>
              </th>
              <td className="py-1">
                <div
                  className="h-2.5 bg-heat-3"
                  style={{ width: `${(d.totalDuration / most) * 100}%` }}
                />
              </td>
              <td className="w-20 py-1 text-right">
                {d.totalDuration > 0 ? formatDuration(d.totalDuration) : ''}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="total font-semibold">
            <th scope="row" className="py-1.5 text-left font-semibold" colSpan={2}>
              total
            </th>
            <td className="py-1.5 text-right">{formatDuration(total)}</td>
          </tr>
        </tfoot>
      </table>
    </Section>
  );
}

function Upcoming({ items }: { items: TodayResponse['upcoming'] }) {
  return (
    <Section title="coming up">
      {items.length === 0 ? (
        <Empty>no dates in the next two weeks.</Empty>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id} className="border-b border-rule py-3">
              <div className="flex justify-between gap-4">
                <Link
                  href={`/rooms/${item.roomId}/${item.kind === 'task' ? 'tasks' : 'calendar'}`}
                  className="hover:underline"
                >
                  {item.title}
                </Link>
                <span className="shrink-0 text-sm leading-6">{relativeDay(item.date)}</span>
              </div>
              <p className="text-sm text-faded">
                {item.label}, {item.roomName}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const FirstDay = () => (
  <div className="max-w-[60ch]">
    <PageHead title="start with a room" />
    <p>
      a room is one client. their hours, tasks, files and messages stay in it, and at the end of
      the month it prints a statement you can send them.
    </p>
    <div className="mt-8 flex flex-wrap gap-3">
      <Link href="/rooms?new" className={buttonClass('solid')}>
        make a room
      </Link>
      <Link href="/join" className={buttonClass()}>
        i was given a code
      </Link>
    </div>
  </div>
);
