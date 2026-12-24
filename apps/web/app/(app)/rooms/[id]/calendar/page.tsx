'use client';

import { useQuery } from '@tanstack/react-query';
import { createEventSchema, EVENT_TYPES, type PublicEvent } from '@workra/shared';
import clsx from 'clsx';
import { useState } from 'react';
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
import { formatDuration, longDay, monthName, plural, today } from '@/lib/format';
import { HEAT, heatLevel, monthEnd, monthWeeks, nextMonth, previousMonth } from '@/lib/heat';
import { useRefetchAll } from '@/lib/hooks';
import { roomCalendarQuery, useAction } from '@/lib/queries';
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

  function show(first: string) {
    setMonth(first);
    setPicked(now.startsWith(first.slice(0, 7)) ? now : first);
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-2xl">{monthName(month).toLowerCase()}</h2>
        <Button onClick={() => show(previousMonth(month))}>earlier</Button>
        <Button onClick={() => show(nextMonth(month))}>later</Button>
        {may('events.write') && <Button onClick={() => setAdding(true)}>add a date</Button>}
      </div>
      <Loaded query={query}>
        {({ days, events }) => {
          const byDate = new Map(days.map((d) => [d.date, d]));
          const most = Math.max(...days.map((d) => d.totalDuration), 1);
          const day = byDate.get(picked);
          const eventsOn = (date: string) => events.filter((e) => e.date.slice(0, 10) === date);
          return (
            <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_20rem]">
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
                          <td key={date} className="h-20 border border-rule p-0 align-top sm:h-24">
                            <button
                              type="button"
                              onClick={() => setPicked(date)}
                              aria-pressed={date === picked}
                              aria-label={[
                                longDay(date),
                                ms > 0 && formatDuration(ms),
                                ...here.map((e) => e.title),
                              ]
                                .filter(Boolean)
                                .join(', ')}
                              className={clsx(
                                'flex h-full w-full flex-col overflow-hidden p-1.5 text-left hover:bg-shade',
                                outside && 'opacity-40',
                                date === picked && 'outline outline-2 -outline-offset-2 outline-ink',
                              )}
                            >
                              <span className="flex w-full items-center justify-between text-sm">
                                <span className={clsx('figures', date === now && 'marked font-medium')}>
                                  {Number(date.slice(8))}
                                </span>
                                {ms > 0 && (
                                  <span className="figures flex items-center gap-1.5 text-faded">
                                    <span className="max-sm:hidden">{formatDuration(ms)}</span>
                                    <span className={clsx('size-3', HEAT[heatLevel(ms, most)])} />
                                  </span>
                                )}
                              </span>
                              {here.map((e) => (
                                <span
                                  key={e.id}
                                  className="mt-1 line-clamp-2 text-[0.75rem] leading-4 max-sm:line-clamp-1"
                                >
                                  {e.title}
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
                {day ? (
                  <p className="figures py-4">
                    {[
                      day.sessionCount > 0 &&
                        `${formatDuration(day.totalDuration)} in ${plural(day.sessionCount, 'session')}`,
                      day.completedTaskCount > 0 &&
                        `${plural(day.completedTaskCount, 'task')} finished`,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    .
                  </p>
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
