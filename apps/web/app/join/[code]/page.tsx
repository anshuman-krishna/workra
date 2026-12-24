'use client';

import { useQuery } from '@tanstack/react-query';
import type { PublicRoom } from '@workra/shared';
import { useParams, useRouter } from 'next/navigation';
import { Shell } from '@/components/shell';
import { Button, DeadEnd, Loaded, PageHead } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { invitePreviewQuery, useAction } from '@/lib/queries';

export default function InvitePage() {
  return (
    <Shell>
      <Invite />
    </Shell>
  );
}

function Invite() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const query = useQuery(invitePreviewQuery(code));
  const join = useAction(() => api<{ room: PublicRoom }>('POST', '/rooms/join', { code }), {
    done: ({ room }) => router.replace(`/rooms/${room.id}`),
  });
  if (query.error instanceof ApiError && [400, 404].includes(query.error.status)) {
    return (
      <DeadEnd title="this invite doesn't work">
        it ran out, was taken back, or let somebody in already. if that was you, the room is in
        your list. if not, ask whoever sent it for a new one.
      </DeadEnd>
    );
  }
  return (
    <Loaded query={query}>
      {(invite) => (
        <>
          <PageHead
            title={invite.roomName}
            lead={`${invite.ownerName} is inviting you in as a ${invite.role}.`}
          />
          <p className="mb-8 max-w-[60ch]">
            {invite.role === 'client'
              ? 'you will see the hours, tasks and files in this room, and you can write in its chat.'
              : 'you will be able to log time, change tasks, add files and write in the chat.'}
          </p>
          <Button look="solid" onClick={() => join.mutate()} disabled={join.isPending}>
            go in
          </Button>
        </>
      )}
    </Loaded>
  );
}
