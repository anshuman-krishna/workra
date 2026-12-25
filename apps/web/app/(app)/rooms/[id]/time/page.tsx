'use client';

import { useQuery } from '@tanstack/react-query';
import type { PublicSession } from '@workra/shared';
import { useState } from 'react';
import { EntryDialog } from '@/components/entry-dialog';
import { EntryList } from '@/components/entry-list';
import { Button, Empty, Loaded, Section } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { dayOf, formatDuration, longDay, plural } from '@/lib/format';
import { hoursQuery, sessionsQuery } from '@/lib/queries';
import { useRoom } from '@/lib/room';

export default function TimePage() {
  const { room, may } = useRoom();
  const me = useAuth((s) => s.user?.id);
  const query = useQuery(sessionsQuery(room.id));
  const [open, setOpen] = useState<PublicSession | 'new'>();

  const editable = (e: PublicSession) =>
    e.endTime !== null && may(e.user.id === me ? 'time.track' : 'time.edit_any');

  return (
    <>
      {may('time.track') && (
        <Button className="mb-8" onClick={() => setOpen('new')}>
          add time by hand
        </Button>
      )}
      <Loaded query={query}>
        {(sessions) => {
          const days = Map.groupBy(sessions, (s) => dayOf(s.startTime));
          if (days.size === 0) return <Empty>no time in this room yet.</Empty>;
          return (
            <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="space-y-10">
                {[...days].map(([day, entries]) => (
                  <section key={day}>
                    <div className="flex items-baseline justify-between border-b border-ink pb-2">
                      <h2>{longDay(day)}</h2>
                      <span className="figures font-semibold">
                        {formatDuration(entries.reduce((ms, e) => ms + (e.duration ?? 0), 0))}
                      </span>
                    </div>
                    <EntryList
                      entries={entries}
                      showPerson={room.memberCount > 1}
                      onOpen={(e) => (editable(e) ? () => setOpen(e) : undefined)}
                    />
                  </section>
                ))}
                {sessions.length === 200 && (
                  <p className="text-faded">the last 200 entries. older ones are in the report.</p>
                )}
              </div>
              <div className="max-lg:order-first">
                <AllTime roomId={room.id} />
              </div>
            </div>
          );
        }}
      </Loaded>
      {open && (
        <EntryDialog
          entry={open === 'new' ? undefined : open}
          roomId={room.id}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

function AllTime({ roomId }: { roomId: string }) {
  const { data } = useQuery(hoursQuery(roomId));
  if (!data) return null;
  const total = data.reduce((ms, h) => ms + h.totalDuration, 0);
  const sessions = data.reduce((n, h) => n + h.sessionCount, 0);
  return (
    <Section title="since the start">
      <table className="figures w-full">
        <tbody>
          {data.length > 1 &&
            data.map((h) => (
              <tr key={h.user.id} className="border-b border-rule">
                <th scope="row" className="py-2.5 text-left font-normal">
                  {h.user.displayName}
                </th>
                <td className="whitespace-nowrap py-2.5 pl-3 text-right text-faded">{plural(h.sessionCount, 'session')}</td>
                <td className="whitespace-nowrap py-2.5 pl-3 text-right">{formatDuration(h.totalDuration)}</td>
              </tr>
            ))}
        </tbody>
        <tfoot>
          <tr className="total font-semibold">
            <th scope="row" className="py-2.5 text-left font-semibold">
              total
            </th>
            <td className="whitespace-nowrap py-2.5 pl-3 text-right font-normal text-faded">{plural(sessions, 'session')}</td>
            <td className="whitespace-nowrap py-2.5 pl-3 text-right">{formatDuration(total)}</td>
          </tr>
        </tfoot>
      </table>
    </Section>
  );
}
