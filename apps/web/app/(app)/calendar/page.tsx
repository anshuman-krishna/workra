'use client';

import { useQuery } from '@tanstack/react-query';
import { addDays, weekStart, type DashboardCalendarDay } from '@workra/shared';
import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { Input, Loaded, PageHead, Section } from '@/components/ui';
import { WithTime } from '@/components/with-time';
import { formatDuration, longDay, plural, shortMonth, today } from '@/lib/format';
import { HEAT, heatLevel } from '@/lib/heat';
import { myCalendarQuery } from '@/lib/queries';

export default function Page() {
  return (
    <WithTime>
      <CalendarPage />
    </WithTime>
  );
}

function CalendarPage() {
  const to = today();
  const from = addDays(weekStart(to), -52 * 7);
  const [picked, setPicked] = useState(to);
  const query = useQuery(myCalendarQuery(from, to));
  return (
    <>
      <PageHead title="the last twelve months" lead="every room together. pick a day to see where it went.">
        <Input
          label="day"
          type="date"
          min={from}
          max={to}
          value={picked}
          onChange={(e) => e.target.value && setPicked(e.target.value)}
        />
      </PageHead>
      <Loaded query={query}>
        {(days) => <Year days={days} from={from} to={to} picked={picked} onPick={setPicked} />}
      </Loaded>
    </>
  );
}

function Year({
  days,
  from,
  to,
  picked,
  onPick,
}: {
  days: DashboardCalendarDay[];
  from: string;
  to: string;
  picked: string;
  onPick: (day: string) => void;
}) {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const total = days.reduce((ms, d) => ms + d.totalDuration, 0);
  const sessions = days.reduce((n, d) => n + d.sessionCount, 0);
  const busiest = days.reduce<DashboardCalendarDay | undefined>(
    (top, d) => (top && top.totalDuration >= d.totalDuration ? top : d),
    undefined,
  );
  const weeks = Array.from({ length: 53 }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => addDays(from, w * 7 + i)),
  );

  const rooms = new Map<string, { name: string; ms: number }>();
  for (const day of days) {
    for (const r of day.rooms) {
      const so = rooms.get(r.roomId) ?? { name: r.roomName, ms: 0 };
      rooms.set(r.roomId, { ...so, ms: so.ms + r.totalDuration });
    }
  }
  const shares = [...rooms].sort((a, b) => b[1].ms - a[1].ms);
  const day = byDate.get(picked);

  return (
    <>
      {/* right to left, so a screen too narrow for the year starts at the newest end. */}
      <div
        role="group"
        aria-label="the year, scrolls sideways"
        tabIndex={0}
        className="-mx-1 overflow-x-auto pb-2"
        dir="rtl"
      >
        {/* a picture of the year. the squares are a shortcut for a mouse, the date field does
            the same for everybody else. */}
        <div
          role="img"
          aria-label={`one square for each day, darker for more hours. ${
            busiest
              ? `the longest was ${longDay(busiest.date)}, ${formatDuration(busiest.totalDuration)}.`
              : 'all of them are empty.'
          }`}
          className="flex min-w-[52rem] gap-[3px] p-1"
          dir="ltr"
          onClick={(e) => {
            const { day } = (e.target as HTMLElement).dataset;
            if (day) onPick(day);
          }}
        >
          {weeks.map((week, w) => (
            <div key={week[0]} className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="h-5 whitespace-nowrap text-sm text-faded">
                {week.some((d) => d.endsWith('-01')) && w < 51
                  ? shortMonth(week[6]).toLowerCase()
                  : ''}
              </span>
              {week.map((date) => {
                const ms = byDate.get(date)?.totalDuration ?? 0;
                if (date > to) return <span key={date} className="aspect-square" />;
                return (
                  <span
                    key={date}
                    data-day={date}
                    title={`${longDay(date)}, ${ms > 0 ? formatDuration(ms) : 'nothing'}`}
                    className={clsx(
                      'aspect-square cursor-pointer',
                      HEAT[heatLevel(ms, busiest?.totalDuration ?? 1)],
                      date === picked && 'outline outline-2 outline-offset-1 outline-mark',
                    )}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-12 md:grid-cols-2">
        <Section title={longDay(picked)}>
          {day ? (
            <Lines
              rows={day.rooms.map((r) => [r.roomId, r.roomName, r.totalDuration])}
              total={day.totalDuration}
              note={plural(day.sessionCount, 'session')}
            />
          ) : (
            <p className="py-4 text-faded">nothing logged.</p>
          )}
        </Section>
        <Section title="all twelve months">
          <Lines
            rows={shares.map(([id, r]) => [id, r.name, r.ms])}
            total={total}
            note={`${plural(sessions, 'session')} on ${plural(days.length, 'day')}`}
          />
        </Section>
      </div>
    </>
  );
}

function Lines({
  rows,
  total,
  note,
}: {
  rows: Array<[id: string, name: string, ms: number]>;
  total: number;
  note: string;
}) {
  return (
    <table className="figures w-full">
      <tbody>
        {rows.map(([id, name, ms]) => (
          <tr key={id} className="border-b border-rule">
            <th scope="row" className="py-2.5 text-left font-normal">
              <Link href={`/rooms/${id}`} className="hover:underline">
                {name}
              </Link>
            </th>
            <td className="whitespace-nowrap py-2.5 pl-3 text-right">{formatDuration(ms)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="total font-semibold">
          <th scope="row" className="py-2.5 text-left font-semibold">
            total <span className="ml-2 font-normal text-faded">{note}</span>
          </th>
          <td className="whitespace-nowrap py-2.5 pl-3 text-right">{formatDuration(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
