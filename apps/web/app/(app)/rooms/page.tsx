'use client';

import { useQuery } from '@tanstack/react-query';
import { createRoomSchema, formatMoney, type PublicRoom } from '@workra/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { buttonClass } from '@/components/button-class';
import { Button, Dialog, Empty, FormError, Input, Loaded, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { useForm } from '@/lib/form';
import { useRefetchAll } from '@/lib/hooks';
import { roomsQuery } from '@/lib/queries';

export default function Page() {
  return (
    <Suspense>
      <Rooms />
    </Suspense>
  );
}

function Rooms() {
  const query = useQuery(roomsQuery);
  const [making, setMaking] = useState(useSearchParams().has('new'));
  return (
    <>
      <PageHead title="rooms" lead="one per client.">
        <Link href="/join" className={buttonClass()}>
          join with a code
        </Link>
        <Button look="solid" onClick={() => setMaking(true)}>
          new room
        </Button>
      </PageHead>
      <Loaded query={query}>
        {(rooms) => {
          const archived = rooms.filter((r) => r.archived);
          return rooms.length === 0 ? (
            <Empty>no rooms yet.</Empty>
          ) : (
            <>
              <RoomTable rooms={rooms.filter((r) => !r.archived)} />
              {archived.length > 0 && (
                <details className="mt-12">
                  <summary className="cursor-pointer text-faded">archived ({archived.length})</summary>
                  <RoomTable rooms={archived} />
                </details>
              )}
            </>
          );
        }}
      </Loaded>
      {making && <NewRoom onClose={() => setMaking(false)} />}
    </>
  );
}

const RoomTable = ({ rooms }: { rooms: PublicRoom[] }) => {
  // only an owner is told the rate.
  const owned = rooms.some((r) => r.billing);
  return (
    <table className="w-full">
      <thead>
        <tr className="border-b border-ink text-left">
          <th scope="col" className="py-2 font-medium">
            name
          </th>
          <th scope="col" className="py-2 pl-4 font-medium max-sm:hidden">
            you are
          </th>
          <th scope="col" className="py-2 pl-4 text-right font-medium">
            people
          </th>
          {owned && (
            <th scope="col" className="py-2 pl-4 text-right font-medium">
              rate
            </th>
          )}
        </tr>
      </thead>
      <tbody className="figures">
        {rooms.map((room) => (
          <tr key={room.id} className="relative border-b border-rule hover:bg-shade">
            <th scope="row" className="py-4 text-left font-heading text-lg font-semibold">
              <Link href={`/rooms/${room.id}`} className="after:absolute after:inset-0">
                {room.name}
              </Link>
            </th>
            <td className="py-4 pl-4 text-faded max-sm:hidden">{room.role}</td>
            <td className="py-4 pl-4 text-right">{room.memberCount}</td>
            {owned && (
              <td className="whitespace-nowrap py-4 pl-4 text-right">
                {room.billing && room.billing.hourlyRate !== null && (
                  <>
                    {formatMoney(room.billing.hourlyRate, room.billing.currency)}
                    <span className="max-sm:hidden"> an hour</span>
                  </>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

function NewRoom({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const refetchAll = useRefetchAll();
  const form = useForm(createRoomSchema, async (input) => {
    const { room } = await api<{ room: PublicRoom }>('POST', '/rooms', input);
    await refetchAll();
    router.push(`/rooms/${room.id}/settings`);
  });
  return (
    <Dialog title="new room" onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="space-y-5">
        <FormError>{form.errors.form}</FormError>
        <Input
          label="who or what is it for?"
          name="name"
          placeholder="Harbour ferries website"
          error={form.errors.name}
          maxLength={80}
          autoComplete="off"
          autoFocus
        />
        <Button type="submit" look="solid" disabled={form.busy}>
          make the room
        </Button>
      </form>
    </Dialog>
  );
}
