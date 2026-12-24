'use client';

import type { PublicSession } from '@workra/shared';
import clsx from 'clsx';
import { formatDuration, timeOf } from '@/lib/format';

export interface ListedEntry extends PublicSession {
  roomName?: string;
}

// a day's lines in the ledger: when, what, how long. narrow puts the times on a line of
// their own, which is what a phone gets anyway.
export function EntryList({
  entries,
  onOpen,
  showPerson = false,
  narrow = false,
}: {
  entries: ListedEntry[];
  onOpen?: (entry: ListedEntry) => ((() => void) | undefined);
  showPerson?: boolean;
  narrow?: boolean;
}) {
  return (
    <ol>
      {entries.map((entry) => {
        const open = onOpen?.(entry);
        const about = [
          entry.roomName,
          showPerson ? entry.user.displayName : null,
          entry.linkedTask && entry.linkedTask.title !== entry.intent
            ? entry.linkedTask.title
            : null,
          entry.billable === false ? 'not billed' : null,
          entry.source === 'manual' ? 'written in' : entry.editedAt ? 'edited' : null,
        ].filter(Boolean);
        return (
          <li
            key={entry.id}
            id={`entry-${entry.id}`}
            className={clsx(
              'grid grid-cols-[1fr_auto] gap-x-4 border-b border-rule py-3 target:bg-shade',
              !narrow && 'sm:grid-cols-[7.5rem_1fr_auto]',
            )}
          >
            <span
              className={clsx(
                'figures text-sm leading-6 text-faded',
                narrow ? 'col-span-2' : 'max-sm:col-span-2',
              )}
            >
              {timeOf(entry.startTime)} to {entry.endTime ? timeOf(entry.endTime) : 'now'}
            </span>
            <div className="min-w-0">
              {open ? (
                <button type="button" onClick={open} className="text-left hover:underline">
                  {entry.intent}
                </button>
              ) : (
                <p>{entry.intent}</p>
              )}
              {entry.summary && <p className="max-w-[65ch] text-faded">{entry.summary}</p>}
              {about.length > 0 && <p className="text-sm text-faded">{about.join(', ')}</p>}
            </div>
            <span className="figures text-right font-medium">
              {entry.duration === null ? 'running' : formatDuration(entry.duration)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
