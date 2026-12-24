'use client';

import { useQuery } from '@tanstack/react-query';
import type { SearchResult } from '@workra/shared';
import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { api, query } from '@/lib/api';
import { dayOf, shortDay } from '@/lib/format';
import { roomsQuery } from '@/lib/queries';
import { currentTheme, setTheme } from '@/lib/theme';

interface Item {
  key: string;
  title: string;
  about: string;
  run: () => void;
}

const PLACE: Record<SearchResult['kind'], (r: SearchResult) => string> = {
  room: (r) => `/rooms/${r.roomId}`,
  task: (r) => `/rooms/${r.roomId}/tasks#task-${r.id}`,
  session: (r) => `/rooms/${r.roomId}/time#entry-${r.id}`,
  file: (r) => `/rooms/${r.roomId}/files#file-${r.id}`,
};
const KIND: Record<SearchResult['kind'], string> = {
  room: 'room',
  task: 'task',
  session: 'time',
  file: 'file',
};

export function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [cursor, setCursor] = useState(0);
  const q = useDeferredValue(text.trim());
  const { data: rooms } = useQuery(roomsQuery);
  const { data: found } = useQuery({
    queryKey: ['me', 'search', q],
    queryFn: async () =>
      (await api<{ results: SearchResult[] }>('GET', `/users/me/search${query({ q })}`)).results,
    enabled: q.length >= 2,
    placeholderData: (previous) => previous,
  });

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const go = (path: string) => () => {
    router.push(path);
    onClose();
  };
  const theme = currentTheme() === 'dark' ? 'light' : 'dark';
  const places: Item[] = [
    { key: 'today', title: 'today', about: 'page', run: go('/today') },
    { key: 'timesheet', title: 'timesheet', about: 'page', run: go('/timesheet') },
    { key: 'calendar', title: 'calendar', about: 'page', run: go('/calendar') },
    { key: 'rooms', title: 'rooms', about: 'page', run: go('/rooms') },
    { key: 'account', title: 'account', about: 'page', run: go('/account') },
    {
      key: 'theme',
      title: `switch to ${theme}`,
      about: 'setting',
      run: () => {
        setTheme(theme);
        onClose();
      },
    },
    ...(rooms ?? []).flatMap((r) => [
      { key: r.id, title: r.name, about: 'room', run: go(`/rooms/${r.id}`) },
      { key: `${r.id}-report`, title: `${r.name}, report`, about: 'page', run: go(`/rooms/${r.id}/report`) },
    ]),
  ];
  const needle = q.toLowerCase();
  const items: Item[] = [
    ...places.filter((p) => p.title.toLowerCase().includes(needle)).slice(0, 8),
    ...(q.length >= 2 ? (found ?? []) : [])
      .filter((r) => r.kind !== 'room')
      .map((r) => ({
        key: r.id,
        title: r.title,
        about: [r.at && shortDay(dayOf(r.at)), r.roomName, KIND[r.kind]].filter(Boolean).join(', '),
        run: go(PLACE[r.kind](r)),
      })),
  ];
  const active = Math.min(cursor, items.length - 1);

  function onKeyDown(e: KeyboardEvent) {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0 && items.length > 0) {
      e.preventDefault();
      const next = (active + step + items.length) % items.length;
      setCursor(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      items[active]?.run();
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="search"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === dialog.current && onClose()}
      className="mx-auto mt-[12vh] w-[min(38rem,calc(100vw-1.5rem))] rounded border border-rule bg-sheet p-0 text-ink shadow-lifted backdrop:bg-[rgb(10_16_22/0.45)]"
    >
      <input
        autoFocus
        role="combobox"
        aria-label="search rooms, tasks, time and files"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={items.length > 0 ? `${listId}-${active}` : undefined}
        placeholder="rooms, tasks, time, files"
        value={text}
        maxLength={80}
        onChange={(e) => {
          setText(e.target.value);
          setCursor(0);
        }}
        onKeyDown={onKeyDown}
        className="h-14 w-full border-b border-rule bg-transparent px-5 text-lg outline-none placeholder:text-faded"
      />
      <ul id={listId} role="listbox" aria-label="results" className="max-h-[50vh] overflow-y-auto py-2">
        {items.map((item, i) => (
          <li
            key={item.key}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseMove={() => i !== active && setCursor(i)}
            onClick={item.run}
            className={clsx(
              'flex cursor-pointer items-baseline justify-between gap-4 px-5 py-2',
              i === active && 'bg-mark text-on-mark',
            )}
          >
            <span className="truncate">{item.title}</span>
            <span className={clsx('shrink-0 text-sm', i !== active && 'text-faded')}>
              {item.about}
            </span>
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="px-5 pb-5 text-faded">nothing called that.</p>}
    </dialog>
  );
}
