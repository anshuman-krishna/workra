import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/button-class';

export const metadata: Metadata = { title: 'not here' };

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-[18vh]">
      <h1>there is no such page</h1>
      <p className="mb-8 mt-3 text-faded">it may have moved, or the address has a typo in it.</p>
      <Link href="/today" className={buttonClass('solid')}>
        go to today
      </Link>
    </main>
  );
}
