'use client';

import '@/lib/form';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { ApiError } from '@/lib/api';

const makeClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // a refusal won't change its mind. only retry when the network was the problem.
        retry: (count, err) => !(err instanceof ApiError) && count < 2,
      },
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
