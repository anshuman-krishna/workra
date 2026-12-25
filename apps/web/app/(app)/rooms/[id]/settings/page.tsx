'use client';

import {
  CURRENCIES,
  currencyDigits,
  currencySchema,
  toMajor,
  toMinor,
  updateRoomSchema,
  type RoomBilling,
} from '@workra/shared';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button, Empty, FormError, Input, Section, Select, TextArea } from '@/components/ui';
import { api } from '@/lib/api';
import { useForm } from '@/lib/form';
import { useRefetchAll } from '@/lib/hooks';
import { useAction } from '@/lib/queries';
import { useRoom } from '@/lib/room';

const amount = (most: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : Number(v.replace(',', '.'))))
    .refine((v) => v === null || (v >= 0 && v <= most), `a number from 0 to ${most}`);

const settingsForm = z.object({
  name: updateRoomSchema.shape.name.unwrap(),
  hourlyRate: amount(1_000_000),
  currency: currencySchema,
  taxPercent: amount(50),
  clientDetails: z.string().trim().max(1000),
});

export default function SettingsPage() {
  const { room } = useRoom();
  if (!room.billing) return <Empty>only the owner of a room can change it.</Empty>;
  return <Settings billing={room.billing} />;
}

function Settings({ billing }: { billing: RoomBilling }) {
  const { room } = useRoom();
  const refetchAll = useRefetchAll();
  const [currency, setCurrency] = useState(billing.currency);
  const form = useForm(settingsForm, async (v) => {
    await api('PATCH', `/rooms/${room.id}`, {
      ...v,
      hourlyRate: v.hourlyRate === null ? null : toMinor(v.hourlyRate, v.currency),
      clientDetails: v.clientDetails || null,
    });
    await refetchAll();
    toast('saved');
  });
  const archive = useAction((archived: boolean) => api('PATCH', `/rooms/${room.id}`, { archived }));

  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Section title="name and money">
        <form onSubmit={form.onSubmit} noValidate className="pt-5">
          <div className="max-w-xl space-y-5">
            <FormError>{form.errors.form}</FormError>
            <Input label="room name" name="name" defaultValue={room.name} error={form.errors.name} />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Input
                label="rate per hour"
                name="hourlyRate"
                inputMode="decimal"
                defaultValue={
                  billing.hourlyRate === null
                    ? ''
                    : toMajor(billing.hourlyRate, billing.currency).toFixed(
                        currencyDigits(billing.currency),
                      )
                }
                error={form.errors.hourlyRate}
              />
              <Select
                label="currency"
                name="currency"
                value={currency}
                onChange={(e) => setCurrency(currencySchema.parse(e.target.value))}
                error={form.errors.currency}
              >
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
              <Input
                label="tax, percent"
                name="taxPercent"
                inputMode="decimal"
                defaultValue={billing.taxPercent ?? ''}
                error={form.errors.taxPercent}
              />
            </div>
            <p className="text-sm text-faded">
              a new rate counts from the next entry on. time you already logged keeps the rate it
              was logged at. leave it empty if this room is not billed by the hour.
            </p>
            <TextArea
              label="the client's address"
              name="clientDetails"
              rows={4}
              defaultValue={billing.clientDetails ?? ''}
              error={form.errors.clientDetails}
              hint="printed on statements with amounts. only you can see it here."
            />
            <Button type="submit" look="solid" disabled={form.busy}>
              save
            </Button>
          </div>
        </form>
      </Section>
      <Section title={room.archived ? 'archived' : 'finished here?'}>
        <p className="py-4 text-faded">
          {room.archived
            ? 'nobody can add to it or change what is in it until you bring it back.'
            : 'an archived room stays readable but nothing in it can change. clocks still running in it stop. you can bring it back any time.'}
        </p>
        <Button onClick={() => archive.mutate(!room.archived)} disabled={archive.isPending}>
          {room.archived ? 'bring it back' : 'archive the room'}
        </Button>
      </Section>
    </div>
  );
}
