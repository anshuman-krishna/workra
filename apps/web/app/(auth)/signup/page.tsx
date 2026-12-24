import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountForm } from '../account-form';

export const metadata: Metadata = { title: 'create an account' };

export default function Page() {
  return (
    <Suspense>
      <AccountForm isNew />
    </Suspense>
  );
}
