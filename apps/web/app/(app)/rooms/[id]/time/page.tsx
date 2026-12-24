'use client';

import { useQuery } from '@tanstack/react-query';
import { can, type PublicSession } from '@workra/shared';
import { useState } from 'react';
import { EntryDialog } from '@/components/entry-dialog';
import { EntryList } from '@/components/entry-list';
import { Button, Empty, Loaded } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { dayOf, formatDuration, longDay } from '@/lib/format';
import { sessionsQuery } from '@/lib/queries';
import { useRoom } from '@/lib/room';

export default function TimePage() {
  const { room, may } = useRoom();
  const me = useAuth((s) => s.user?.id);
  const query = useQuery(sessionsQuery(room.id));
  const [open, setOpen] = useState<PublicSession | 'new'>();

  const editable = (e: PublicSession) =>
    may('time.track') && e.endTime !== null && (e.user.id === me || can(room.role, 'time.edit_any'));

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
