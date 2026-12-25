'use client';

import { useQuery } from '@tanstack/react-query';
import {
  createTaskSchema,
  TASK_STATUSES,
  taskStatusSchema,
  type PublicTask,
  type TaskStatus,
} from '@workra/shared';
import clsx from 'clsx';
import { useState } from 'react';
import { z } from 'zod';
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
import { useForm } from '@/lib/form';
import { dayOf, formatDuration, relativeDay, shortDay, today } from '@/lib/format';
import { useRefetchAll } from '@/lib/hooks';
import { membersQuery, tasksQuery, taskTimeQuery, timerQuery, useAction } from '@/lib/queries';
import { useRoom } from '@/lib/room';

const LABEL: Record<TaskStatus, string> = { in_progress: 'doing', todo: 'to do', done: 'done' };
const ORDER: TaskStatus[] = ['in_progress', 'todo', 'done'];

export default function TasksPage() {
  const { room, may } = useRoom();
  const query = useQuery(tasksQuery(room.id));
  const [open, setOpen] = useState<string>();
  const [allDone, setAllDone] = useState(false);
  const task = query.data?.find((t) => t.id === open);
  return (
    <>
      {may('tasks.write') && <QuickAdd roomId={room.id} />}
      <Loaded query={query}>
        {(tasks) => (
          <div className="space-y-12">
            {ORDER.map((status) => {
              const mine = tasks.filter((t) => t.status === status);
              if (status === 'done') {
                mine.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
              }
              if (mine.length === 0 && status !== 'todo') return null;
              const shown = status === 'done' && !allDone ? mine.slice(0, 5) : mine;
              return (
                <Section key={status} title={LABEL[status]}>
                  {mine.length === 0 && <Empty>nothing waiting.</Empty>}
                  <ul>
                    {shown.map((t) => (
                      <Row key={t.id} task={t} onOpen={() => setOpen(t.id)} />
                    ))}
                  </ul>
                  {shown.length < mine.length && (
                    <Button look="text" className="mt-4" onClick={() => setAllDone(true)}>
                      {mine.length - shown.length} more
                    </Button>
                  )}
                </Section>
              );
            })}
          </div>
        )}
      </Loaded>
      {task && <TaskDialog task={task} onClose={() => setOpen(undefined)} />}
    </>
  );
}

function QuickAdd({ roomId }: { roomId: string }) {
  const refetchAll = useRefetchAll();
  const [round, setRound] = useState(0);
  const form = useForm(createTaskSchema.pick({ title: true }), async (input) => {
    await api('POST', `/rooms/${roomId}/tasks`, input);
    setRound(round + 1);
    await refetchAll();
  });
  return (
    <form key={round} onSubmit={form.onSubmit} noValidate className="mb-10 flex items-start gap-2">
      <Input
        label="new task"
        hideLabel
        name="title"
        placeholder="new task"
        autoComplete="off"
        maxLength={200}
        error={form.errors.title ?? form.errors.form}
        wrap="flex-1 max-w-xl"
        autoFocus={round > 0}
      />
      <Button type="submit" disabled={form.busy}>
        add
      </Button>
    </form>
  );
}

function Row({ task, onOpen }: { task: PublicTask; onOpen: () => void }) {
  const { room, may } = useRoom();
  const { data: timer } = useQuery(timerQuery);
  const done = task.status === 'done';
  const late = !done && task.dueDate !== null && task.dueDate.slice(0, 10) < today();
  const toggle = useAction(() =>
    api('PATCH', `/tasks/${task.id}`, { status: done ? 'todo' : 'done' }),
  );
  const start = useAction(() =>
    api('POST', '/sessions/start', {
      roomId: room.id,
      intent: task.title,
      linkedTaskId: task.id,
    }),
  );
  return (
    <li
      id={`task-${task.id}`}
      className="flex items-baseline gap-3 border-b border-rule py-3 target:bg-shade"
    >
      <input
        type="checkbox"
        checked={toggle.isPending ? !done : done}
        disabled={!may('tasks.write') || toggle.isPending}
        onChange={() => toggle.mutate()}
        aria-label={`${task.title}, done`}
        className="size-4 shrink-0 translate-y-0.5"
      />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpen}
          className={clsx('text-left hover:underline', done && 'text-faded line-through')}
        >
          {task.title}
        </button>
        {task.description && !done && (
          <p className="max-w-[65ch] text-faded">{task.description}</p>
        )}
      </div>
      <span className={clsx('shrink-0 text-right text-sm leading-6', late ? 'text-bad' : 'text-faded')}>
        {done
          ? task.completedAt && shortDay(dayOf(task.completedAt))
          : task.dueDate && `due ${relativeDay(task.dueDate)}`}
      </span>
      <span className="w-24 shrink-0 truncate text-right text-sm leading-6 text-faded max-sm:hidden">
        {task.assignee?.displayName}
      </span>
      {may('time.track') && !done && (
        <Button
          look="text"
          disabled={Boolean(timer?.session) || start.isPending}
          onClick={() => start.mutate()}
          aria-label={`start the timer on ${task.title}`}
        >
          start
        </Button>
      )}
    </li>
  );
}

// a form can only send strings, so "nobody" and "no date" arrive empty.
const taskForm = z.object({
  title: createTaskSchema.shape.title,
  description: z.string().trim().max(2000, 'that is too long'),
  status: taskStatusSchema,
  assignedTo: z.string(),
  dueDate: z.string(),
});

function TaskDialog({ task, onClose }: { task: PublicTask; onClose: () => void }) {
  const { room, may } = useRoom();
  const refetchAll = useRefetchAll();
  const { data: members } = useQuery(membersQuery(room.id));
  const form = useForm(taskForm, async (v) => {
    await api('PATCH', `/tasks/${task.id}`, {
      ...v,
      description: v.description || null,
      assignedTo: v.assignedTo || null,
      dueDate: v.dueDate || null,
    });
    await refetchAll();
    onClose();
  });
  const remove = useAction(() => api('DELETE', `/tasks/${task.id}`), {
    done: onClose,
    quiet: true,
  });

  return (
    <Dialog title="task" onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate>
        <fieldset disabled={!may('tasks.write')} className="space-y-4">
          <FormError>{form.errors.form}</FormError>
          <FormError error={remove.error} />
          <Input
            label="title"
            name="title"
            defaultValue={task.title}
            error={form.errors.title}
            maxLength={200}
          />
          <TextArea
            label="notes"
            name="description"
            defaultValue={task.description ?? ''}
            error={form.errors.description}
            maxLength={2000}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Select label="state" name="status" defaultValue={task.status}>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {LABEL[s]}
                </option>
              ))}
            </Select>
            <Select
              key={members ? 'ready' : 'waiting'}
              label="whose"
              name="assignedTo"
              defaultValue={task.assignee?.id ?? ''}
            >
              <option value="">nobody</option>
              {members?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </Select>
            <Input
              label="due"
              type="date"
              name="dueDate"
              defaultValue={task.dueDate?.slice(0, 10)}
              error={form.errors.dueDate}
            />
          </div>
          {may('tasks.write') && (
            <div className="flex items-center justify-between gap-4 pt-2">
              <Button type="submit" look="solid" disabled={form.busy}>
                save
              </Button>
              <ConfirmButton look="text" sure="really delete it?" onConfirm={() => remove.mutate()}>
                delete task
              </ConfirmButton>
            </div>
          )}
        </fieldset>
      </form>
      <TaskTime task={task} />
    </Dialog>
  );
}

const NEWEST = 8;

function TaskTime({ task }: { task: PublicTask }) {
  const { room } = useRoom();
  const { data } = useQuery(taskTimeQuery(room.id, task.id));
  if (!data) return null;
  const older = data.length - NEWEST;
  return (
    <div className="mt-7">
      <h3 className="border-b border-rule pb-1">time on this</h3>
      {data.length === 0 ? (
        <p className="py-3 text-faded">none yet.</p>
      ) : (
        <table className="figures w-full text-sm">
          <tbody>
            {data.slice(0, NEWEST).map((s) => (
              <tr key={s.id} className="border-b border-rule align-baseline">
                <td className="w-16 py-2 text-faded">{shortDay(dayOf(s.startTime))}</td>
                <td className="py-2 pr-3 [overflow-wrap:anywhere]">
                  {s.intent === task.title ? s.user.displayName : `${s.user.displayName}, ${s.intent}`}
                </td>
                <td className="whitespace-nowrap py-2 text-right">
                  {s.duration === null ? 'running' : formatDuration(s.duration)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="total font-semibold">
              <th scope="row" colSpan={2} className="py-2 text-left font-semibold">
                total
                {older > 0 && (
                  <span className="ml-2 font-normal text-faded">with {older} older ones</span>
                )}
              </th>
              <td className="whitespace-nowrap py-2 text-right">
                {formatDuration(data.reduce((ms, s) => ms + (s.duration ?? 0), 0))}
              </td>
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  );
}
