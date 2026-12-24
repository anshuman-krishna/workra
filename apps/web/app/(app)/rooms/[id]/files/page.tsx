'use client';

import { useQuery } from '@tanstack/react-query';
import type { PublicFile } from '@workra/shared';
import clsx from 'clsx';
import { useRef, useState } from 'react';
import { Button, ConfirmButton, Empty, Loaded } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { openFile, uploadFile } from '@/lib/files';
import { dayOf, fileSize, fullDay } from '@/lib/format';
import { filesQuery, useAction, versionsQuery } from '@/lib/queries';
import { useRoom } from '@/lib/room';

export default function FilesPage() {
  const { room, may } = useRoom();
  const query = useQuery(filesQuery(room.id));
  const picker = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const upload = useAction(async (files: File[]) => {
    for (const file of files) await uploadFile(room.id, file);
  });

  return (
    <div
      onDragOver={(e) => {
        if (!may('files.write')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (may('files.write')) upload.mutate([...e.dataTransfer.files]);
      }}
      className={clsx('min-h-64', over && 'outline-dashed outline-2 outline-offset-8 outline-ink')}
    >
      {may('files.write') && (
        <div className="mb-8 flex flex-wrap items-center gap-4">
          <Button onClick={() => picker.current?.click()} disabled={upload.isPending}>
            {upload.isPending ? 'uploading' : 'upload'}
          </Button>
          <p className="text-sm text-faded">
            or drop files anywhere here. the same name again becomes the next version.
          </p>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            aria-label="files to upload"
            onChange={(e) => {
              upload.mutate([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
        </div>
      )}
      <Loaded query={query}>
        {(files) =>
          files.length === 0 ? (
            <Empty>no files yet.</Empty>
          ) : (
            <ul className="border-t border-ink">
              {files.map((f) => (
                <FileRow key={f.id} file={f} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </div>
  );
}

function FileRow({ file }: { file: PublicFile }) {
  const { may } = useRoom();
  const me = useAuth((s) => s.user?.id);
  const [showOlder, setShowOlder] = useState(false);
  const versions = useQuery({ ...versionsQuery(file.id), enabled: showOlder });
  const open = useAction((id: string) => openFile(id));
  const remove = useAction(() => api('DELETE', `/files/${file.id}`));
  const mayDelete = may('files.write') && (file.uploadedBy.id === me || may('files.delete_any'));

  return (
    <li id={`file-${file.id}`} className="border-b border-rule py-3 target:bg-shade">
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <button
          type="button"
          onClick={() => open.mutate(file.id)}
          className="min-w-0 truncate text-left font-medium hover:underline max-sm:w-full sm:flex-1"
        >
          {file.name}
        </button>
        <span className="figures text-sm text-faded">
          {fileSize(file.size)}, {file.uploadedBy.displayName}, {fullDay(dayOf(file.createdAt))}
        </span>
        {file.version > 1 && (
          <Button look="text" aria-expanded={showOlder} onClick={() => setShowOlder(!showOlder)}>
            version {file.version}
          </Button>
        )}
        {mayDelete && (
          <ConfirmButton
            look="text"
            aria-label={`delete ${file.name}`}
            onConfirm={() => remove.mutate()}
          >
            delete
          </ConfirmButton>
        )}
      </div>
      {showOlder && (
        <ol className="mt-2 border-l border-rule pl-4">
          {versions.data
            ?.filter((v) => v.id !== file.id)
            .map((v) => (
              <li key={v.id} className="figures py-1 text-sm">
                <button type="button" onClick={() => open.mutate(v.id)} className="hover:underline">
                  version {v.version}
                </button>{' '}
                <span className="text-faded">
                  {fileSize(v.size)}, {v.uploadedBy.displayName}, {fullDay(dayOf(v.createdAt))}
                </span>
              </li>
            ))}
        </ol>
      )}
    </li>
  );
}
