'use client';

import { useQuery } from '@tanstack/react-query';
import type { NewInvite, RoomMember } from '@workra/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Button,
  ConfirmButton,
  CopyButton,
  Empty,
  intoView,
  Loaded,
  Section,
  Select,
} from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dayOf, fullDay, relativeDay } from '@/lib/format';
import { invitesQuery, membersQuery, useAction } from '@/lib/queries';
import { useRoom } from '@/lib/room';

const ROLES = [
  ['collaborator', 'works here: tracks time, edits tasks'],
  ['client', 'sees the work, writes in chat, adds files'],
] as const;

export default function PeoplePage() {
  const { room, may } = useRoom();
  const query = useQuery(membersQuery(room.id));
  return (
    <div className="max-w-3xl space-y-14">
      <Section title="in this room">
        <Loaded query={query}>
          {(members) => members.map((m) => <Person key={m.id} member={m} />)}
        </Loaded>
      </Section>
      {may('room.manage') && <Invites />}
    </div>
  );
}

function Person({ member }: { member: RoomMember }) {
  const { room, may } = useRoom();
  const router = useRouter();
  const isMe = useAuth((s) => s.user?.id) === member.id;
  const path = `/rooms/${room.id}/members/${member.id}`;
  const setRole = useAction((role: string) => api('PATCH', path, { role }));
  const remove = useAction(() => api('DELETE', path));
  const leave = useAction(() => api('POST', `/rooms/${room.id}/leave`), {
    done: () => router.replace('/rooms'),
  });
  const manageable = may('room.manage') && member.role !== 'owner';
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-rule py-3">
      <p className="mr-auto">
        {member.displayName}
        {isMe && ' (you)'}
        <span className="block text-sm text-faded">since {fullDay(dayOf(member.joinedAt))}</span>
      </p>
      {manageable ? (
        <Select
          label={`role of ${member.displayName}`}
          hideLabel
          value={member.role}
          onChange={(e) => setRole.mutate(e.target.value)}
          disabled={setRole.isPending}
        >
          {ROLES.map(([role]) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </Select>
      ) : (
        <span className="text-faded">{member.role}</span>
      )}
      {manageable && (
        <ConfirmButton
          look="text"
          aria-label={`remove ${member.displayName}`}
          onConfirm={() => remove.mutate()}
        >
          remove
        </ConfirmButton>
      )}
      {isMe && member.role !== 'owner' && (
        <ConfirmButton look="text" sure="really leave?" onConfirm={() => leave.mutate()}>
          leave the room
        </ConfirmButton>
      )}
    </div>
  );
}

function Invites() {
  const { room } = useRoom();
  const pending = useQuery(invitesQuery(room.id));
  const [role, setRole] = useState('collaborator');
  const [made, setMade] = useState<NewInvite>();
  const create = useAction(
    () => api<{ invite: NewInvite }>('POST', `/rooms/${room.id}/invites`, { role }),
    { done: ({ invite }) => setMade(invite) },
  );
  const revoke = useAction((id: string) => api('DELETE', `/rooms/${room.id}/invites/${id}`), {
    done: () => setMade(undefined),
  });
  return (
    <Section title="invite someone">
      <form
        className="flex flex-wrap items-end gap-3 pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Select
          label="as a"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          hint={ROLES.find(([r]) => r === role)?.[1]}
          wrap="w-72"
        >
          {ROLES.map(([r]) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        <Button type="submit" look="solid" className="mb-6" disabled={create.isPending}>
          make a link
        </Button>
      </form>
      {made && (
        <div
          key={made.link}
          role="status"
          {...intoView('mt-5 rounded border border-faded bg-sheet p-4')}
        >
          <p className="mb-3">
            send this to one person. it works once, and it is only shown now.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 truncate font-sans">{made.link}</code>
            <CopyButton text={made.link}>copy the link</CopyButton>
          </div>
          <p className="figures mt-3 text-sm text-faded">or read out the code: {made.code}</p>
        </div>
      )}
      <Loaded query={pending}>
        {(invites) =>
          invites.length === 0 ? (
            <Empty>no invites waiting.</Empty>
          ) : (
            <ul className="mt-5 border-t border-rule">
              {invites.map((i) => (
                <li key={i.id} className="flex justify-between gap-4 border-b border-rule py-3">
                  <span>
                    a {i.role}, expires {relativeDay(dayOf(i.expiresAt))}
                  </span>
                  <Button look="text" onClick={() => revoke.mutate(i.id)}>
                    take it back
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </Section>
  );
}
