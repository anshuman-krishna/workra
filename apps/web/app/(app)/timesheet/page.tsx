'use client';

import { useQuery } from '@tanstack/react-query';
import { addDays, weekStart, type TimesheetEntry } from '@workra/shared';
import clsx from 'clsx';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { EntryDialog } from '@/components/entry-dialog';
import { EntryList } from '@/components/entry-list';
import { Button, Empty, Loaded, PageHead } from '@/components/ui';
import { WithTime } from '@/components/with-time';
import { download, query as params } from '@/lib/api';
import { formatDuration, longDay, shortDay, today, weekday, zone } from '@/lib/format';
import { useMayChange, useWorkRooms } from '@/lib/hooks';
import { timesheetQuery, useAction } from '@/lib/queries';

export default function Page() {
  return (
    <Suspense>
      <WithTime>
        <Timesheet />
      </WithTime>
    </Suspense>
  );
}

const sum = (entries: TimesheetEntry[]) => entries.reduce((ms, e) => ms + (e.duration ?? 0), 0);

function Timesheet() {
  const router = useRouter();
  const asked = useSearchParams().get('week');
  const thisWeek = weekStart(today());
  const from = asked && /^\d{4}-\d\d-\d\d$/.test(asked) ? weekStart(asked) : thisWeek;
  const to = addDays(from, 6);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));

  const query = useQuery(timesheetQuery(from, to));
  const mayAdd = Boolean(useWorkRooms()?.length);
  const mayChange = useMayChange();
  const [open, setOpen] = useState<{ entry?: TimesheetEntry; day?: string }>();
  const csv = useAction(() =>
    download('GET', `/users/me/timesheet.csv${params({ from, to, tz: zone() })}`),
  );
  const show = (week: string) =>
    router.replace(week === thisWeek ? '/timesheet' : `/timesheet?week=${week}`, { scroll: false });

  return (
    <>
      <PageHead
        title={`${shortDay(from)} to ${shortDay(to)}`}
        lead={from === thisWeek ? 'this week' : undefined}
      >
        <Button onClick={() => show(addDays(from, -7))}>earlier</Button>
        <Button onClick={() => show(addDays(from, 7))} disabled={from >= thisWeek}>
          later
        </Button>
        <Button onClick={() => csv.mutate()} disabled={csv.isPending}>
          csv
        </Button>
        {mayAdd && (
          <Button look="solid" onClick={() => setOpen({})}>
            add time
          </Button>
        )}
      </PageHead>
      <Loaded query={query}>
        {({ entries }) => (
          <>
            <Grid
              days={days}
              entries={entries}
              onAdd={mayAdd ? (day) => setOpen({ day }) : undefined}
            />
            <div className="mt-14 space-y-10">
              {entries.length === 0 && (
                <Empty>nothing logged this week.</Empty>
              )}
              {days.map((day) => {
                const mine = entries.filter((e) => e.day === day);
                if (mine.length === 0) return null;
                return (
                  <section key={day}>
                    <div className="flex items-baseline justify-between border-b border-ink pb-2">
                      <h2>{longDay(day)}</h2>
                      <span className="figures font-semibold">{formatDuration(sum(mine))}</span>
                    </div>
                    <EntryList
                      entries={mine}
                      onOpen={(e) =>
                        mayChange(e) ? () => setOpen({ entry: { ...e, day, roomName: '' } }) : undefined
                      }
                    />
                  </section>
                );
              })}
            </div>
          </>
        )}
      </Loaded>
      {open && <EntryDialog {...open} onClose={() => setOpen(undefined)} />}
    </>
  );
}

function Grid({
  days,
  entries,
  onAdd,
}: {
  days: string[];
  entries: TimesheetEntry[];
  onAdd?: (day: string) => void;
}) {
  const now = today();
  const rooms = [...new Map(entries.map((e) => [e.roomId, e.roomName]))].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const cell = (ms: number) => (ms > 0 ? formatDuration(ms) : '');
  return (
    <div className="overflow-x-auto">
      <table className="figures w-full min-w-[46rem] table-fixed">
        <caption className="sr-only">hours per room and day</caption>
        <thead>
          <tr className="border-b border-ink text-left">
            <th scope="col" className="sticky left-0 w-[24%] bg-paper py-2 font-medium">
              room
            </th>
            {days.map((day) => (
              <th key={day} scope="col" className="py-2 text-right font-medium">
                {onAdd && day <= now ? (
                  <button
                    type="button"
                    onClick={() => onAdd(day)}
                    title={`add time on ${longDay(day)}`}
                    className={clsx('min-h-6 min-w-6 hover:underline', day === now && 'marked')}
                  >
                    {weekday(day).toLowerCase()} {Number(day.slice(8))}
                  </button>
                ) : (
                  <span className={clsx(day > now && 'text-faded', day === now && 'marked')}>
                    {weekday(day).toLowerCase()} {Number(day.slice(8))}
                  </span>
                )}
              </th>
            ))}
            <th scope="col" className="py-2 text-right font-medium">
              total
            </th>
          </tr>
        </thead>
        <tbody>
          {rooms.map(([id, name]) => {
            const mine = entries.filter((e) => e.roomId === id);
            return (
              <tr key={id} className="border-b border-rule">
                <th scope="row" className="sticky left-0 bg-paper py-2.5 pr-4 text-left font-normal">
                  {name}
                </th>
                {days.map((day) => (
                  <td key={day} className="py-2.5 text-right">
                    {cell(sum(mine.filter((e) => e.day === day)))}
                  </td>
                ))}
                <td className="py-2.5 text-right font-medium">{cell(sum(mine))}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="total font-semibold">
            <th scope="row" className="sticky left-0 bg-paper py-2.5 text-left font-semibold">
              total
            </th>
            {days.map((day) => (
              <td key={day} className="py-2.5 text-right">
                {cell(sum(entries.filter((e) => e.day === day)))}
              </td>
            ))}
            <td className="py-2.5 text-right">{formatDuration(sum(entries))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
