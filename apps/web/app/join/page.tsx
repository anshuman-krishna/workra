'use client';

import { joinRoomSchema } from '@workra/shared';
import { useRouter } from 'next/navigation';
import { Shell } from '@/components/shell';
import { Button, Input, PageHead } from '@/components/ui';
import { useForm } from '@/lib/form';

export default function JoinPage() {
  const router = useRouter();
  const form = useForm(joinRoomSchema, ({ code }) => {
    router.push(`/join/${code}`);
    return Promise.resolve();
  });
  return (
    <Shell>
      <PageHead title="join a room" lead="with the code someone gave you." />
      <form onSubmit={form.onSubmit} noValidate className="flex max-w-md items-start gap-3">
        <Input
          label="invite code"
          hideLabel
          name="code"
          placeholder="ten letters and digits"
          autoComplete="off"
          autoCapitalize="characters"
          error={form.errors.code}
          wrap="flex-1"
        />
        <Button type="submit" look="solid">
          look it up
        </Button>
      </form>
    </Shell>
  );
}
