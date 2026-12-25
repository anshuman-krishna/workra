'use client';

import { useQuery } from '@tanstack/react-query';
import { startSessionSchema, type PublicRoom, type PublicSession } from '@workra/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { dayOf, howLong, longDay, stopwatch, timeOf } from '@/lib/format';
import { useNow, useRefetchAll, useWorkRooms } from '@/lib/hooks';
import { useForm } from '@/lib/form';
import { draftText, meQuery, roomsQuery, timerQuery, useAction } from '@/lib/queries';
import { Button, ConfirmButton, Dialog, FormError, Input, Select, TextArea } from './ui';

const FORGOTTEN = 8 * 3_600_000;

// on every page, always in the same place. empty it asks what you're about to do, running it
// is the only yellow thing on the screen.
export function Clock() {
  const { data } = useQuery(timerQuery);
  const rooms = useWorkRooms();
  if (data?.session) return <Running session={data.session} skew={data.skew} />;
  if (rooms?.length === 0) return null;
  if (!data || !rooms) return <div className="h-[61px] border-rule max-sm:border-t sm:border-b" />;
  return <Idle rooms={rooms} />;
}

function Idle({ rooms }: { rooms: PublicRoom[] }) {
  const { id: pageRoom } = useParams<{ id?: string }>();
  const [picked, setPicked] = useState<string>();
  const refetchAll = useRefetchAll();
  const form = useForm(startSessionSchema, async (input) => {
    await api('POST', '/sessions/start', input);
    await refetchAll();
  });

  const roomId = picked ?? rooms.find((r) => r.id === pageRoom)?.id ?? rooms[0].id;
  const problem = form.errors.intent ?? form.errors.form;
  return (
    <form
      onSubmit={form.onSubmit}
      noValidate
      aria-label="start the timer"
      className="group border-rule bg-paper max-sm:border-t sm:border-b"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2.5 sm:flex-nowrap sm:px-6">
        <Input
          label="what are you about to do?"
          hideLabel
          name="intent"
          placeholder="what are you about to do?"
          autoComplete="off"
          maxLength={200}
          wrap="min-w-0 flex-1"
          className="border-transparent bg-transparent !px-0 sm:text-lg"
        />
        <Select
          label="room"
          hideLabel
          name="roomId"
          value={roomId}
          onChange={(e) => setPicked(e.target.value)}
          // a phone only has room for this once you start typing.
          wrap="max-sm:order-first max-sm:hidden max-sm:w-full max-sm:group-focus-within:block sm:w-56"
        >
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
        <Button type="submit" look="solid" disabled={form.busy}>
          start
        </Button>
        {problem && (
          <p role="alert" className="w-full text-sm text-bad sm:w-auto">
            {problem}
          </p>
        )}
      </div>
    </form>
  );
}

function Running({ session, skew }: { session: PublicSession; skew: number }) {
  const now = useNow();
  const [stopping, setStopping] = useState(false);
  const { data: rooms } = useQuery(roomsQuery);
  const elapsed = now + skew - Date.parse(session.startTime);
  return (
    <div className="bg-mark text-on-mark" role="region" aria-label="running timer">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-2.5 sm:gap-6 sm:px-6">
        <span className="figures font-heading text-2xl font-semibold" data-testid="elapsed">
          {stopwatch(elapsed)}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate font-medium">{session.intent}</p>
          <Link href={`/rooms/${session.roomId}/time`} className="block truncate text-sm">
            {rooms?.find((r) => r.id === session.roomId)?.name}
            {session.linkedTask && session.linkedTask.title !== session.intent
              ? `, ${session.linkedTask.title}`
              : ''}
          </Link>
        </div>
        <button
          type="button"
          onClick={() => setStopping(true)}
          className="h-10 rounded bg-on-mark px-5 font-medium text-mark"
        >
          stop
        </button>
      </div>
      {stopping && (
        <StopDialog
          session={session}
          skew={skew}
          forgotten={elapsed > FORGOTTEN}
          onClose={() => setStopping(false)}
        />
      )}
    </div>
  );
}

const localMinute = (at: number) => `${dayOf(at)}T${timeOf(at)}`;

function StopDialog({
  session,
  skew,
  forgotten,
  onClose,
}: {
  session: PublicSession;
  skew: number;
  forgotten: boolean;
  onClose: () => void;
}) {
  const { data: me } = useQuery(meQuery);
  // the work ended when stop was pressed, not when the note was written or the api heard.
  const [pressed] = useState(Date.now);
  const opened = localMinute(pressed);
  const [ended, setEnded] = useState(opened);
  const [summary, setSummary] = useState('');

  const stop = useAction(
    () =>
      api<{ session: PublicSession }>('POST', '/sessions/stop', {
        summary: summary.trim() || undefined,
        endTime: new Date(ended === opened ? pressed + skew : ended).toISOString(),
      }),
    { done: (saved) => toast(`saved, ${howLong(saved.session.duration ?? 0)}`), quiet: true },
  );
  const discard = useAction(() => api('DELETE', `/sessions/${session.id}`), {
    done: 'thrown away',
    quiet: true,
  });
  const draft = useAction(() => draftText('/sessions/active/draft'), {
    done: setSummary,
    quiet: true,
  });

  return (
    <Dialog title="stop the clock" onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          stop.mutate();
        }}
      >
        <p>
          {session.intent}, since {timeOf(session.startTime)}
          {!opened.startsWith(dayOf(session.startTime)) && ` on ${longDay(dayOf(session.startTime))}`}.
        </p>
        <FormError error={stop.error} />
        <FormError error={discard.error} />
        <FormError error={draft.error} />
        <TextArea
          label="what came of it?"
          hint="optional. it goes on the report under this entry."
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={1000}
          autoFocus
        />
        {me?.drafting && (
          <Button look="text" onClick={() => draft.mutate()} disabled={draft.isPending}>
            {draft.isPending ? 'drafting' : 'draft this with a language model'}
          </Button>
        )}
        <Input
          label="ended at"
          type="datetime-local"
          value={ended}
          min={localMinute(Date.parse(session.startTime))}
          max={opened}
          onChange={(e) => setEnded(e.target.value)}
          required
          hint={
            forgotten
              ? 'this has been running for a long time. if you forgot about it, put in when you really stopped.'
              : undefined
          }
        />
        <div className="flex items-center justify-between gap-4 pt-2">
          <Button type="submit" look="solid" disabled={stop.isPending}>
            stop and save
          </Button>
          <ConfirmButton
            look="text"
            sure="really throw it away?"
            onConfirm={() => discard.mutate()}
          >
            throw this one away
          </ConfirmButton>
        </div>
      </form>
    </Dialog>
  );
}
