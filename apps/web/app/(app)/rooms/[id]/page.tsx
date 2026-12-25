'use client';

import { useQuery } from '@tanstack/react-query';
import { addDays, weekStart } from '@workra/shared';
import Link from 'next/link';
import { useState } from 'react';
import { ActivityList } from '@/components/activity-list';
import { Button, Empty, Loaded, Section, Select } from '@/components/ui';
import { formatDuration, plural, relativeDay, today } from '@/lib/format';
import { activityQuery, membersQuery, roomCalendarQuery, tasksQuery } from '@/lib/queries';
import { useRoom } from '@/lib/room';

export default function Overview() {
  const { room } = useRoom();
  const now = today();
  const from = weekStart(now);
  const tasks = useQuery(tasksQuery(room.id));
  const members = useQuery(membersQuery(room.id));
  const calendar = useQuery(roomCalendarQuery(room.id, from, addDays(from, 34)));

  const week = calendar.data?.days.filter((d) => d.date <= addDays(from, 6)) ?? [];
  const hours = week.reduce((ms, d) => ms + d.totalDuration, 0);
  const events = calendar.data?.events.filter((e) => e.date.slice(0, 10) >= now) ?? [];

  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-12 lg:order-last">
        <Section title="this week">
          <p className="figures py-4">
            <span className="font-heading text-3xl font-semibold">{formatDuration(hours)}</span>
            <span className="ml-3 text-faded">
              in {plural(week.reduce((n, d) => n + d.sessionCount, 0), 'session')}
            </span>
          </p>
        </Section>
        <Section title="dates">
          {events.length === 0 ? (
            <Empty>none set.</Empty>
          ) : (
            events.slice(0, 5).map((e) => (
              <p key={e.id} className="flex justify-between gap-4 border-b border-rule py-3">
                <span>
                  {e.title}
                  <span className="block text-sm text-faded">{e.type}</span>
                </span>
                <span className="shrink-0 text-sm leading-6">{relativeDay(e.date)}</span>
              </p>
            ))
          )}
        </Section>
        <Section title="people">
          {members.data?.map((m) => (
            <p key={m.id} className="flex justify-between gap-4 border-b border-rule py-3">
              <span>{m.displayName}</span>
              <span className="text-faded">{m.role}</span>
            </p>
          ))}
        </Section>
      </div>
      <div className="space-y-12">
        <Section
          title="open tasks"
          aside={
            <Link href={`/rooms/${room.id}/tasks`} className="link text-sm">
              all tasks
            </Link>
          }
        >
          <Loaded query={tasks}>
            {(all) => {
              const open = all
                .filter((t) => t.status !== 'done')
                .sort((a, b) => (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
              if (open.length === 0) return <Empty>nothing open.</Empty>;
              return open.slice(0, 6).map((t) => (
                <p key={t.id} className="flex justify-between gap-4 border-b border-rule py-3">
                  <Link href={`/rooms/${room.id}/tasks#task-${t.id}`} className="hover:underline">
                    {t.title}
                  </Link>
                  <span className="shrink-0 text-sm leading-6 text-faded">
                    {t.dueDate ? `due ${relativeDay(t.dueDate)}` : ''}
                  </span>
                </p>
              ));
            }}
          </Loaded>
        </Section>
        <Activity roomId={room.id} />
      </div>
    </div>
  );
}

// messages have a tab of their own and aren't in this list.
const KINDS = [
  ['session', 'time'],
  ['task', 'tasks'],
  ['file', 'files'],
  ['event', 'dates'],
  ['room', 'people'],
] as const;

function Activity({ roomId }: { roomId: string }) {
  const [limit, setLimit] = useState(15);
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>();
  const query = useQuery({ ...activityQuery(roomId, limit, kind), placeholderData: (old) => old });
  return (
    <Section
      title="what happened"
      aside={
        <Select
          label="show"
          hideLabel
          className="!h-8 text-sm"
          value={kind ?? ''}
          onChange={(e) => setKind(KINDS.find(([k]) => k === e.target.value)?.[0])}
        >
          <option value="">everything</option>
          {KINDS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      }
    >
      <Loaded query={query}>
        {(rows) => (
          <>
            {rows.length === 0 && <Empty>nothing of that kind yet.</Empty>}
            <ActivityList rows={rows.map((row) => ({ ...row, roomId }))} />
            {rows.length === limit && limit < 100 && (
              <Button look="text" className="mt-4" onClick={() => setLimit(Math.min(100, limit + 30))}>
                further back
              </Button>
            )}
          </>
        )}
      </Loaded>
    </Section>
  );
}
