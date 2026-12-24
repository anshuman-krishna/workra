import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/wordmark';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-sm px-6 py-[12vh]">
      <Link href="/" className="mb-12 inline-block text-3xl leading-none" aria-label="workra, home">
        <Wordmark />
      </Link>
      {children}
    </main>
  );
}
