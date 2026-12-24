'use client';

import '@/lib/form';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { tryAgain, waitBefore } from '@/lib/patience';

const makeClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: tryAgain,
        retryDelay: waitBefore,
      },
      // without a connection a press fails now. held back, it would go through later on, when
      // nobody expects it any more.
      mutations: { networkMode: 'always' },
    },
  });

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster
        position="top-center"
        toastOptions={{
          unstyled: true,
          classNames: {
            toast: 'w-full rounded bg-ink px-4 py-3 text-sm font-medium text-paper shadow-lifted',
            error: 'border-l-4 border-mark',
            icon: 'hidden',
          },
        }}
      />
    </QueryClientProvider>
  );
}
