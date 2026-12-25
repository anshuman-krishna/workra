'use client';

import { useQuery } from '@tanstack/react-query';
import type { PublicSession, TodayResponse } from '@workra/shared';
import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { ActivityList } from '@/components/activity-list';
import { EntryDialog } from '@/components/entry-dialog';
import { EntryList } from '@/components/entry-list';
import { FirstDay } from '@/components/first-day';
import { Button, Empty, Loaded, PageHead, Section } from '@/components/ui';
import { formatDuration, longDay, relativeDay, today, weekday } from '@/lib/format';
import { useMayChange, useWorkRooms } from '@/lib/hooks';
import { roomsQuery, todayQuery } from '@/lib/queries';

export default function TodayPage() {
  const query = useQuery(todayQuery);
  const { data: rooms } = useQuery(roomsQuery);
  const mayAdd = Boolean(useWorkRooms()?.length);
  const [adding, setAdding] = useState(false);

  if (rooms?.length === 0) return <FirstDay />;
  return (
    <>
      <PageHead title={longDay(query.data?.date ?? today())} lead={query.data?.sentence}>
        {mayAdd && <Button onClick={() => setAdding(true)}>add time by hand</Button>}
      </PageHead>
      <Loaded query={query}>
        {(all) => {
          // with a single room, naming it on every line is noise.
          const data = rooms?.length === 1 ? withoutRoomNames(all) : all;
          return data.sentence === null ? <Watching data={data} /> : <Working data={data} />;
        }}
      </Loaded>
      {adding && <EntryDialog onClose={() => setAdding(false)} />}
    </>
  );
}

const unnamed = <T extends { roomName: string }>(list: T[]) =>
  list.map((item) => ({ ...item, roomName: '' }));

const withoutRoomNames = (data: TodayResponse): TodayResponse => ({
  ...data,
  entries: unnamed(data.entries),
  completedTasks: unnamed(data.completedTasks),
  upcoming: unnamed(data.upcoming),
  news: unnamed(data.news),
});

// for a client: no log and no hours, only what they came to find out.
const Watching = ({ data }: { data: TodayResponse }) => (
  <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
    <Section title="what happened">
      {data.news.length > 0 ? (
        <ActivityList rows={data.news} />
      ) : (
        <Empty>nothing in the last two weeks.</Empty>
      )}
    </Section>
    <div className="max-lg:order-first">
      <Upcoming items={data.upcoming} />
    </div>
  </div>
);

function Working({ data }: { data: TodayResponse }) {
  const mayChange = useMayChange();
  const [open, setOpen] = useState<PublicSession>();
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
      <div className="space-y-12 lg:row-span-2">
        <Section title="the log">
          {data.entries.length === 0 ? (
            <Empty>nothing yet. write down what you are about to do and press start.</Empty>
          ) : (
            <EntryList
              entries={data.entries}
              onOpen={(e) => (mayChange(e) ? () => setOpen(e) : undefined)}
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
      {data.news.length > 0 && (
        <Section title="what the others did">
          <ActivityList rows={data.news} />
        </Section>
      )}
      {open && <EntryDialog entry={open} onClose={() => setOpen(undefined)} />}
    </div>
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
            <td className="whitespace-nowrap py-1.5 text-right">{formatDuration(total)}</td>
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
                {[item.label, item.roomName].filter(Boolean).join(', ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
