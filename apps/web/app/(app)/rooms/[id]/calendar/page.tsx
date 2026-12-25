'use client';

import { useQuery } from '@tanstack/react-query';
import { createEventSchema, EVENT_TYPES, type PublicEvent } from '@workra/shared';
import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { EntryList } from '@/components/entry-list';
import {
  Button,
  ConfirmButton,
  Dialog,
  Empty,
  FormError,
  Input,
  Loaded,
  Section,
  Select,
  TextArea,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useForm } from '@/lib/form';
import { dayOf, formatDuration, longDay, longMonth, monthName, plural, today } from '@/lib/format';
import { HEAT, heatLevel, monthEnd, monthWeeks, nextMonth, previousMonth } from '@/lib/heat';
import { useRefetchAll } from '@/lib/hooks';
import { daySessionsQuery, roomCalendarQuery, tasksQuery, useAction } from '@/lib/queries';
import { useRoom } from '@/lib/room';

const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export default function RoomCalendarPage() {
  const { room, may } = useRoom();
  const me = useAuth((s) => s.user?.id);
  const now = today();
  const [month, setMonth] = useState(`${now.slice(0, 7)}-01`);
  const [picked, setPicked] = useState(now);
  const [adding, setAdding] = useState(false);
  const weeks = monthWeeks(month);
  const query = useQuery({
    ...roomCalendarQuery(room.id, weeks[0][0], weeks[weeks.length - 1][6]),
    placeholderData: (old) => old,
  });
  const end = monthEnd(month);
  const inMonth = query.data?.days.filter((d) => d.date >= month && d.date <= end) ?? [];
  const add = (of: 'totalDuration' | 'sessionCount' | 'completedTaskCount') =>
    inMonth.reduce((sum, d) => sum + d[of], 0);

  function show(first: string) {
    setMonth(first);
    setPicked(now.startsWith(first.slice(0, 7)) ? now : first);
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="mr-auto max-sm:w-full">
          <h2 className="text-2xl">{monthName(month).toLowerCase()}</h2>
          <p className="figures mt-1 text-faded">
            {inMonth.length === 0
              ? 'no work in it.'
              : `${formatDuration(add('totalDuration'))} in ${plural(add('sessionCount'), 'session')}, ${plural(add('completedTaskCount'), 'task')} finished.`}
          </p>
        </div>
        <Button onClick={() => show(previousMonth(month))}>earlier</Button>
        <Button onClick={() => show(`${now.slice(0, 7)}-01`)}>today</Button>
        <Button onClick={() => show(nextMonth(month))}>later</Button>
        {may('events.write') && <Button onClick={() => setAdding(true)}>add a date</Button>}
      </div>
      <Loaded query={query}>
        {({ days, events }) => {
          const byDate = new Map(days.map((d) => [d.date, d]));
          const most = Math.max(...days.map((d) => d.totalDuration), 1);
          const eventsOn = (date: string) => events.filter((e) => e.date.slice(0, 10) === date);
          return (
            <div className="grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <table className="w-full table-fixed border-collapse">
                <caption className="sr-only">hours and dates in {monthName(month)}</caption>
                <thead>
                  <tr>
                    {WEEKDAYS.map((d) => (
                      <th key={d} scope="col" className="pb-2 text-left text-sm font-normal text-faded">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((week) => (
                    <tr key={week[0]}>
                      {week.map((date) => {
                        const ms = byDate.get(date)?.totalDuration ?? 0;
                        const here = eventsOn(date);
                        const outside = date < month || date > end;
                        return (
                          <td key={date} className="h-20 border border-rule p-0 align-top [overflow-wrap:anywhere] sm:h-24">
                            <button
                              type="button"
                              onClick={() => setPicked(date)}
                              aria-pressed={date === picked}
                              className={clsx(
                                'flex h-full w-full flex-col overflow-hidden p-1.5 text-left hover:bg-shade',
                                outside && 'bg-shade text-faded',
                                date === picked && 'outline outline-2 -outline-offset-2 outline-ink',
                              )}
                            >
                              <span className="flex w-full items-center justify-between text-sm">
                                <span className={clsx('figures', date === now && 'marked font-medium')}>
                                  {Number(date.slice(8))}
                                  <span className="sr-only"> {longMonth(date)} </span>
                                </span>
                                {ms > 0 && (
                                  <span className={clsx('size-3', HEAT[heatLevel(ms, most)])} />
                                )}
                              </span>
                              {ms > 0 && (
                                <span className="figures text-sm text-faded max-sm:sr-only">
                                  {formatDuration(ms)}
                                </span>
                              )}
                              {here.map((e) => (
                                // a phone has room for a mark. the title is in the day below.
                                <span key={e.id} className="mt-1 w-full max-sm:h-1.5 max-sm:bg-ink">
                                  <span className="line-clamp-2 text-[0.75rem] leading-4 max-sm:sr-only">
                                    {e.title}
                                  </span>
                                </span>
                              ))}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Section title={longDay(picked)}>
                {eventsOn(picked).map((e) => (
                  <EventLine
                    key={e.id}
                    event={e}
                    mayDelete={may(e.createdBy.id === me ? 'events.write' : 'events.delete_any')}
                  />
                ))}
                {byDate.has(picked) ? (
                  <DayWork roomId={room.id} day={picked} />
                ) : (
                  eventsOn(picked).length === 0 && <Empty>nothing here.</Empty>
                )}
              </Section>
            </div>
          );
        }}
      </Loaded>
      {adding && <AddDate roomId={room.id} day={picked} onClose={() => setAdding(false)} />}
    </>
  );
}

// what was worked on and finished that day.
function DayWork({ roomId, day }: { roomId: string; day: string }) {
  const { room } = useRoom();
  const { data: entries = [] } = useQuery(daySessionsQuery(roomId, day));
  const { data: tasks = [] } = useQuery(tasksQuery(roomId));
  const finished = tasks.filter((t) => t.completedAt && dayOf(t.completedAt) === day);
  return (
    <>
      <EntryList entries={entries} showPerson={room.memberCount > 1} narrow />
      {finished.map((t) => (
        <p key={t.id} className="border-b border-rule py-3">
          <Link href={`/rooms/${roomId}/tasks#task-${t.id}`} className="hover:underline">
            {t.title}
          </Link>
          <span className="block text-sm text-faded">finished</span>
        </p>
      ))}
    </>
  );
}

function EventLine({ event, mayDelete }: { event: PublicEvent; mayDelete: boolean }) {
  const remove = useAction(() => api('DELETE', `/events/${event.id}`));
  return (
    <div className="border-b border-rule py-3">
      <div className="flex justify-between gap-4">
        <p className="font-medium">{event.title}</p>
        {mayDelete && (
          <ConfirmButton
            look="text"
            aria-label={`delete ${event.title}`}
            onConfirm={() => remove.mutate()}
          >
            delete
          </ConfirmButton>
        )}
      </div>
      <p className="text-sm text-faded">
        {event.type}, added by {event.createdBy.displayName}
      </p>
      {event.description && <p className="mt-1">{event.description}</p>}
    </div>
  );
}

function AddDate({ roomId, day, onClose }: { roomId: string; day: string; onClose: () => void }) {
  const refetchAll = useRefetchAll();
  const form = useForm(createEventSchema, async (input) => {
    await api('POST', `/rooms/${roomId}/events`, input);
    await refetchAll();
    onClose();
  });
  return (
    <Dialog title="add a date" onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="space-y-4">
        <FormError>{form.errors.form}</FormError>
        <Input label="what" name="title" error={form.errors.title} maxLength={200} autoFocus />
        <div className="grid grid-cols-2 gap-4">
          <Input label="when" type="date" name="date" defaultValue={day} error={form.errors.date} />
          <Select label="kind" name="type">
            {EVENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </div>
        <TextArea label="notes" name="description" error={form.errors.description} maxLength={2000} />
        <Button type="submit" look="solid" disabled={form.busy}>
          add
        </Button>
      </form>
    </Dialog>
  );
}
