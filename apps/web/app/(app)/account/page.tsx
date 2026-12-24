'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { changePasswordSchema, updateProfileSchema, type PublicUser } from '@workra/shared';
import clsx from 'clsx';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, FormError, Input, Loaded, PageHead, Section, TextArea } from '@/components/ui';
import { api, messageOf } from '@/lib/api';
import { signedOut, useAuth } from '@/lib/auth';
import { useForm } from '@/lib/form';
import { dayOf, relativeDay, timeOf } from '@/lib/format';
import { devicesQuery, meQuery, useAction } from '@/lib/queries';
import { currentTheme, setTheme, type Theme } from '@/lib/theme';

export default function AccountPage() {
  const query = useQuery(meQuery);
  const signOut = useMutation({
    mutationFn: () => api('POST', '/auth/logout'),
    onSuccess: signedOut,
    onError: (err) => toast.error(messageOf(err)),
  });
  return (
    <>
      <PageHead title="account" lead={query.data?.user.email}>
        <Button onClick={() => signOut.mutate()} disabled={signOut.isPending}>
          sign out
        </Button>
      </PageHead>
      <Loaded query={query}>
        {({ user }) => (
          <div className="grid gap-x-14 gap-y-14 lg:grid-cols-2">
            <Profile user={user} />
            <div className="space-y-14">
              <Password />
              <Devices />
              <Paper />
            </div>
          </div>
        )}
      </Loaded>
    </>
  );
}

function Profile({ user }: { user: PublicUser }) {
  const form = useForm(updateProfileSchema, async (input) => {
    const res = await api<{ user: PublicUser }>('PATCH', '/users/me', {
      ...input,
      billingDetails: input.billingDetails || null,
    });
    useAuth.setState({ user: res.user });
    toast('saved');
  });
  return (
    <Section title="you">
      <form onSubmit={form.onSubmit} noValidate className="space-y-5 pt-5">
        <FormError>{form.errors.form}</FormError>
        <Input
          label="full name"
          name="name"
          defaultValue={user.name}
          error={form.errors.name}
          hint="printed on statements."
          autoComplete="name"
        />
        <Input
          label="shown to others as"
          name="displayName"
          defaultValue={user.displayName}
          error={form.errors.displayName}
          autoComplete="nickname"
        />
        <TextArea
          label="your address and tax number"
          name="billingDetails"
          rows={4}
          defaultValue={user.billingDetails ?? ''}
          error={form.errors.billingDetails}
          hint="goes at the top of a statement with amounts on it."
        />
        <Button type="submit" look="solid" disabled={form.busy}>
          save
        </Button>
      </form>
    </Section>
  );
}

function Password() {
  const [round, setRound] = useState(0);
  const form = useForm(changePasswordSchema, async (input) => {
    await api('POST', '/users/me/password', input);
    setRound(round + 1);
    toast('password changed. every other device is signed out.');
  });
  return (
    <Section title="password">
      <form key={round} onSubmit={form.onSubmit} noValidate className="space-y-5 pt-5">
        <FormError>{form.errors.form}</FormError>
        <Input
          label="current password"
          type="password"
          name="currentPassword"
          autoComplete="current-password"
          error={form.errors.currentPassword}
        />
        <Input
          label="new password"
          type="password"
          name="newPassword"
          autoComplete="new-password"
          error={form.errors.newPassword}
          hint="at least 10 characters. changing it signs you out everywhere else."
        />
        <Button type="submit" disabled={form.busy}>
          change password
        </Button>
      </form>
    </Section>
  );
}

function browserOf(agent: string | null): string {
  if (!agent) return 'unknown browser';
  const browser = /(Firefox|Edg|OPR|Chrome|Safari)\//.exec(agent)?.[1] ?? 'a browser';
  const system = /(iPhone|iPad|Android|Mac OS X|Windows|Linux)/.exec(agent)?.[1];
  const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', 'Mac OS X': 'macOS' };
  return [names[browser] ?? browser, system && (names[system] ?? system)].filter(Boolean).join(' on ');
}

function Devices() {
  const query = useQuery(devicesQuery);
  const others = useAction(() => api('POST', '/users/me/devices/sign-out-others'), {
    done: 'signed out everywhere else',
  });
  return (
    <Section title="signed in on">
      <Loaded query={query}>
        {(devices) => (
          <>
            <ul>
              {devices.map((d) => (
                <li key={d.id} className="flex justify-between gap-4 border-b border-rule py-3">
                  <span>{browserOf(d.userAgent)}</span>
                  <span className="text-faded">
                    {d.current
                      ? 'this one'
                      : `${relativeDay(dayOf(d.lastUsedAt))}, ${timeOf(d.lastUsedAt)}`}
                  </span>
                </li>
              ))}
            </ul>
            {devices.length > 1 && (
              <Button className="mt-5" onClick={() => others.mutate()} disabled={others.isPending}>
                sign out the others
              </Button>
            )}
          </>
        )}
      </Loaded>
    </Section>
  );
}

function Paper() {
  const [theme, pick] = useState<Theme>(currentTheme);
  return (
    <Section title="light or dark">
      <div className="flex gap-3 pt-5">
        {(['light', 'dark'] as const).map((t) => (
          <Button
            key={t}
            aria-pressed={theme === t}
            className={clsx(theme === t && 'border-mark bg-mark text-on-mark hover:!bg-mark')}
            onClick={() => {
              setTheme(t);
              pick(t);
            }}
          >
            {t}
          </Button>
        ))}
      </div>
    </Section>
  );
}
