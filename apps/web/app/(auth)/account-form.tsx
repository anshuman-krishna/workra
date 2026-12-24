'use client';

import { loginSchema, signupSchema, type AuthResponse } from '@workra/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { Button, FormError, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { signedIn } from '@/lib/auth';
import { useForm } from '@/lib/form';
import { safeNext } from '@/lib/next-url';
import { useSession } from '@/lib/session';

export function AccountForm({ isNew = false }: { isNew?: boolean }) {
  const router = useRouter();
  const next = useSearchParams().get('next');
  const status = useSession();

  useEffect(() => {
    if (status === 'in') router.replace(safeNext(next, window.location.origin));
  }, [status, next, router]);

  const form = useForm(isNew ? signupSchema : loginSchema, async (input) => {
    const res = await api<AuthResponse>('POST', isNew ? '/auth/signup' : '/auth/login', input);
    signedIn(res.user, res.accessToken);
  });

  const other = next ? `?next=${encodeURIComponent(next)}` : '';
  return (
    <>
      <h1>{isNew ? 'create an account' : 'sign in'}</h1>
      {next?.startsWith('/join/') && (
        <p className="mt-2 text-faded">your invite opens right after.</p>
      )}
      <form method="post" onSubmit={form.onSubmit} noValidate className="mt-8 space-y-5">
        <FormError>{form.errors.form}</FormError>
        {isNew && (
          <Input label="your name" name="name" autoComplete="name" error={form.errors.name} />
        )}
        <Input
          label="email"
          type="email"
          name="email"
          autoComplete="email"
          error={form.errors.email}
        />
        <Input
          label="password"
          type="password"
          name="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          error={form.errors.password}
          hint={isNew ? 'at least 10 characters. a short sentence works well.' : undefined}
        />
        <Button type="submit" look="solid" className="w-full" disabled={form.busy}>
          {isNew ? 'create account' : 'sign in'}
        </Button>
      </form>
      <p className="mt-8 text-faded">
        {isNew ? 'been here before? ' : 'first time? '}
        <Link className="link text-ink" href={(isNew ? '/login' : '/signup') + other}>
          {isNew ? 'sign in' : 'create an account'}
        </Link>
      </p>
    </>
  );
}
