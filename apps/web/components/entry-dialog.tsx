'use client';

import { useQuery } from '@tanstack/react-query';
import {
  addDays,
  createEntrySchema,
  isoDay,
  type PublicSession,
  type PublicTask,
  type SessionChange,
} from '@workra/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { api } from '@/lib/api';
import { dayOf, fullDay, howLong, longDay, timeOf, today } from '@/lib/format';
import { useForm } from '@/lib/form';
import { useRefetchAll, useWorkRooms } from '@/lib/hooks';
import { changesQuery, tasksQuery, useAction } from '@/lib/queries';
import {
  Button,
  ConfirmButton,
  Dialog,
  DialogActions,
  FormError,
  Input,
  Select,
  TextArea,
} from './ui';

const clock = z.string().regex(/^\d\d:\d\d$/, 'pick a time');

const entryForm = z.object({
  roomId: createEntrySchema.shape.roomId,
  day: isoDay,
  from: clock,
  to: clock,
  intent: createEntrySchema.shape.intent,
  summary: z.string().trim().max(1000),
  linkedTaskId: z.string(),
  billable: z.string().optional(),
});

interface When {
  day: string;
  from: string;
  to: string;
}

function span({ day, from, to }: When) {
  const start = new Date(`${day}T${from}`);
  // ending "before" it started means it ran past midnight.
  const end = new Date(`${to < from ? addDays(day, 1) : day}T${to}`);
  return { start, end, length: end.getTime() - start.getTime() };
}

// the last hour if it's about today, a plain morning hour if it isn't.
function suggest(day?: string): When {
  const now = Date.now();
  if (day && day !== dayOf(now)) return { day, from: '09:00', to: '10:00' };
  const hourAgo = now - 3_600_000;
  const from = dayOf(hourAgo) === dayOf(now) ? timeOf(hourAgo) : '00:00';
  return { day: dayOf(now), from, to: timeOf(now) };
}

export function EntryDialog({
  entry,
  roomId: fixedRoom,
  day,
  onClose,
}: {
  entry?: PublicSession;
  roomId?: string;
  day?: string;
  onClose: () => void;
}) {
  const rooms = useWorkRooms();
  const refetchAll = useRefetchAll();
  const [picked, setPicked] = useState(entry?.roomId ?? fixedRoom);
  const roomId = picked ?? rooms?.[0]?.id ?? '';
  const { data: tasks } = useQuery({ ...tasksQuery(roomId), enabled: roomId !== '' });

  const before = entry && {
    day: dayOf(entry.startTime),
    from: timeOf(entry.startTime),
    to: timeOf(entry.endTime ?? entry.startTime),
  };
  const [when, setWhen] = useState<When>(before ?? (() => suggest(day)));
  // the form has minutes, the timer has milliseconds. times nobody touched stay as they are.
  const moved = !before || (['day', 'from', 'to'] as const).some((k) => before[k] !== when[k]);
  const length = moved ? span(when).length : (entry?.duration ?? 0);

  const form = useForm(entryForm, async (v) => {
    const { start, end } = span(v);
    const text = {
      intent: v.intent,
      summary: v.summary || null,
      linkedTaskId: v.linkedTaskId || null,
      billable: v.billable === 'on',
    };
    const times = moved ? { startTime: start.toISOString(), endTime: end.toISOString() } : {};
    if (entry) await api('PATCH', `/sessions/${entry.id}`, { ...text, ...times });
    else await api('POST', '/sessions', { roomId: v.roomId, ...text, ...times });
    await refetchAll();
    onClose();
    toast(entry ? 'saved' : `added, ${howLong(length)} on ${longDay(v.day)}`);
  });

  const remove = useAction(() => api('DELETE', `/sessions/${entry?.id}`), {
    done: onClose,
    quiet: true,
  });

  return (
    <Dialog title={entry ? 'change entry' : 'add time'} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="space-y-4">
        <FormError>{form.errors.form}</FormError>
        <FormError error={remove.error} />
        {entry || fixedRoom ? (
          <input type="hidden" name="roomId" value={roomId} />
        ) : (
          <Select
            label="room"
            name="roomId"
            value={roomId}
            error={form.errors.roomId}
            onChange={(e) => setPicked(e.target.value)}
          >
            {rooms?.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
          <Input
            label="day"
            type="date"
            name="day"
            max={today()}
            value={when.day}
            error={form.errors.day}
            onChange={(e) => setWhen({ ...when, day: e.target.value })}
            wrap="max-sm:col-span-2"
          />
          <Input
            label="from"
            type="time"
            name="from"
            value={when.from}
            error={form.errors.from}
            onChange={(e) => setWhen({ ...when, from: e.target.value })}
          />
          <Input
            label="to"
            type="time"
            name="to"
            value={when.to}
            error={form.errors.to}
            onChange={(e) => setWhen({ ...when, to: e.target.value })}
          />
        </div>
        {length > 0 && (
          <p className="text-sm text-faded">
            {howLong(length)}
            {when.to < when.from && ', ending the next day'}
          </p>
        )}
        <Input
          label="what was it for?"
          name="intent"
          defaultValue={entry?.intent}
          error={form.errors.intent}
          maxLength={200}
          autoComplete="off"
        />
        <TextArea
          label="what came of it?"
          name="summary"
          defaultValue={entry?.summary ?? ''}
          error={form.errors.summary}
          maxLength={1000}
        />
        <Select
          // the options arrive after the first paint, and a select drops a value it has no
          // option for.
          key={`${roomId} ${tasks ? 'ready' : 'waiting'}`}
          label="task"
          name="linkedTaskId"
          defaultValue={entry?.linkedTask?.id ?? ''}
        >
          <option value="">none</option>
          {tasks?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="billable"
            defaultChecked={entry?.billable ?? true}
            className="size-4"
          />
          bill this to the client
        </label>
        <DialogActions>
          <Button type="submit" look="solid" disabled={form.busy}>
            {entry ? 'save changes' : 'add entry'}
          </Button>
          {entry && (
            <ConfirmButton look="text" sure="really delete it?" onConfirm={() => remove.mutate()}>
              delete entry
            </ConfirmButton>
          )}
        </DialogActions>
      </form>
      {entry && <Trail sessionId={entry.id} tasks={tasks ?? []} />}
    </Dialog>
  );
}

const FIELD: Record<string, string> = {
  startTime: 'start',
  endTime: 'end',
  intent: 'what for',
  summary: 'outcome',
  linkedTaskId: 'task',
  billable: 'billed',
};

function show(field: string, value: unknown, tasks: PublicTask[]): string {
  if (value === null || value === undefined || value === '') return 'nothing';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (field === 'linkedTaskId') return tasks.find((t) => t.id === text)?.title ?? 'a deleted task';
  if (field === 'startTime' || field === 'endTime') return `${fullDay(dayOf(text))} ${timeOf(text)}`;
  return `"${text}"`;
}

function Trail({ sessionId, tasks }: { sessionId: string; tasks: PublicTask[] }) {
  const { data } = useQuery(changesQuery(sessionId));
  if (!data || data.length === 0) return null;
  return (
    <div className="mt-7 border-t border-rule pt-4 text-sm">
      <h3 className="mb-2 text-base">history</h3>
      <ol className="space-y-2">
        {data.map((change) => (
          <TrailLine key={change.id} change={change} tasks={tasks} />
        ))}
      </ol>
    </div>
  );
}

const TrailLine = ({ change, tasks }: { change: SessionChange; tasks: PublicTask[] }) => (
  <li>
    <p className="text-faded">
      {change.kind === 'created' ? 'written in' : change.kind} by {change.by.displayName},{' '}
      {fullDay(dayOf(change.at))} {timeOf(change.at)}
    </p>
    {change.kind === 'edited' &&
      change.changes.map((c) => (
        <p key={c.field}>
          {FIELD[c.field] ?? c.field}: <s className="text-faded">{show(c.field, c.from, tasks)}</s>{' '}
          {show(c.field, c.to, tasks)}
        </p>
      ))}
  </li>
);
