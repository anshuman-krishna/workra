'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import type { PublicFile, PublicMessage } from '@workra/shared';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, ConfirmButton, Empty } from '@/components/ui';
import { api, messageOf } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { openFile, uploadFile } from '@/lib/files';
import { dayOf, longDay, timeOf } from '@/lib/format';
import { fetchMessages, useAction } from '@/lib/queries';
import { useRoom } from '@/lib/room';

const PAGE = 40;

export default function ChatPage() {
  const { room, may } = useRoom();
  const query = useInfiniteQuery({
    queryKey: ['room', room.id, 'messages'],
    queryFn: ({ pageParam }) => fetchMessages(room.id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) =>
      page.length === PAGE
        ? page.reduce((oldest, m) => (m.createdAt < oldest ? m.createdAt : oldest), page[0].createdAt)
        : undefined,
  });
  const messages = (query.data?.pages.flat() ?? []).toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const days = Map.groupBy(messages, (m) => dayOf(m.createdAt));

  const end = useRef<HTMLDivElement>(null);
  const newest = messages.at(-1)?.id;
  useEffect(() => {
    if (newest) end.current?.scrollIntoView({ block: 'end' });
  }, [newest]);

  return (
    <div className="max-w-3xl">
      {query.isError && (
        <p role="alert" className="mb-4 text-bad">
          {messageOf(query.error)}
        </p>
      )}
      {query.hasNextPage && (
        <Button
          look="text"
          className="mb-6"
          onClick={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
        >
          earlier messages
        </Button>
      )}
      {query.isSuccess && messages.length === 0 && <Empty>nobody has said anything yet.</Empty>}
      <div role="log" aria-label="messages" className="space-y-8">
        {[...days].map(([day, said]) => (
          <section key={day}>
            <h2 className="border-b border-rule pb-1 text-base">{longDay(day)}</h2>
            {said.map((m, i) => (
              <Line key={m.id} message={m} follows={said[i - 1]?.sender.id === m.sender.id} />
            ))}
          </section>
        ))}
      </div>
      {may('chat.write') && <Composer roomId={room.id} />}
      <div ref={end} className="scroll-mb-32" />
    </div>
  );
}

function Line({ message, follows }: { message: PublicMessage; follows: boolean }) {
  const me = useAuth((s) => s.user?.id);
  const { may } = useRoom();
  const remove = useAction(() => api('DELETE', `/messages/${message.id}`));
  const open = useAction((id: string) => openFile(id));
  return (
    <div className="group grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 pt-3">
      <div className="min-w-0">
        {!follows && <p className="font-medium">{message.sender.displayName}</p>}
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
        {message.attachments.map((a) => (
          <Button key={a.id} look="text" className="mr-4" onClick={() => open.mutate(a.id)}>
            {a.name}
          </Button>
        ))}
      </div>
      <div className="figures text-right text-sm leading-6 text-faded">
        {message.sender.id === me && may('chat.write') && (
          <ConfirmButton
            look="text"
            className="mr-3 focus:opacity-100 group-hover:opacity-100 sm:opacity-0"
            aria-label="delete this message"
            onConfirm={() => remove.mutate()}
          >
            delete
          </ConfirmButton>
        )}
        {timeOf(message.createdAt)}
      </div>
    </div>
  );
}

function Composer({ roomId }: { roomId: string }) {
  const [text, setText] = useState('');
  const [attached, setAttached] = useState<PublicFile[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const attach = useAction(async (files: File[]) => {
    for (const file of files) {
      const uploaded = await uploadFile(roomId, file);
      setAttached((have) => [...have, uploaded.file]);
    }
  });
  const send = useAction(
    () =>
      api('POST', `/rooms/${roomId}/messages`, {
        content: text,
        attachmentFileIds: attached.map((f) => f.id),
      }),
    {
      done: () => {
        setText('');
        setAttached([]);
      },
    },
  );
  function submit() {
    if (send.isPending) return;
    if (text.trim()) send.mutate();
    else if (attached.length > 0) toast('say something about the file first');
  }
  return (
    <form
      className="mt-10 border-t border-ink pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        aria-label="message"
        placeholder="write to the room"
        rows={2}
        maxLength={4000}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        className="w-full resize-none rounded border border-faded bg-sheet px-3 py-2 placeholder:text-faded"
      />
      {attached.length > 0 && (
        <p className="mt-1 text-sm">
          with {attached.map((f) => f.name).join(', ')}{' '}
          <Button look="text" onClick={() => setAttached([])}>
            leave out
          </Button>
        </p>
      )}
      <div className="mt-2 flex items-center gap-4">
        <Button type="submit" look="solid" disabled={send.isPending}>
          send
        </Button>
        <Button look="text" onClick={() => picker.current?.click()} disabled={attach.isPending}>
          {attach.isPending ? 'uploading' : 'attach a file'}
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="files to attach"
          onChange={(e) => {
            attach.mutate([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
    </form>
  );
}
