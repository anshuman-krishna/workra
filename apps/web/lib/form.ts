'use client';

import { inWords } from '@workra/shared';
import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { z } from 'zod';
import { messageOf } from './api';

// zod compiles validators with new Function where it can, which our csp forbids.
z.config({ jitless: true, customError: inWords });

export interface FormState {
  errors: Record<string, string>;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

const never = () => () => undefined;

// reads the form's own fields and checks them with the schema the api uses.
export function useForm<Schema extends z.ZodType>(
  schema: Schema,
  submit: (values: z.output<Schema>) => Promise<unknown>,
): FormState {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // a form the server printed can be seen before anything listens to it. sent then, the
  // browser would put its fields in the address, passwords too.
  const listening = useSyncExternalStore(never, () => true, () => false);

  async function run(form: HTMLFormElement) {
    const parsed = schema.safeParse(Object.fromEntries(new FormData(form)));
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) found[String(issue.path[0])] ??= issue.message;
      setErrors(found);
      form.querySelector<HTMLElement>(`[name="${Object.keys(found)[0]}"]`)?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await submit(parsed.data);
    } catch (err) {
      setErrors({ form: messageOf(err) });
    } finally {
      setBusy(false);
    }
  }

  return {
    errors,
    busy: busy || !listening,
    onSubmit: (event) => {
      event.preventDefault();
      void run(event.currentTarget);
    },
  };
}
