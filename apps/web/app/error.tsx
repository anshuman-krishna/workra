'use client';

import { Button } from '@/components/ui';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-6 py-[18vh]">
      <h1>this page broke</h1>
      <p className="mb-8 mt-3 text-faded">
        nothing you saved is lost. if it keeps happening, reloading usually helps more than trying
        again.
      </p>
      <Button look="solid" onClick={reset}>
        try again
      </Button>
    </main>
  );
}
