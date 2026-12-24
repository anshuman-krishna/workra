'use client';

import { useQuery } from '@tanstack/react-query';
import type { SharedReport } from '@workra/shared';
import { useParams } from 'next/navigation';
import { Statement } from '@/components/statement';
import { buttonClass } from '@/components/button-class';
import { Loaded } from '@/components/ui';
import { absolute, api } from '@/lib/api';

export default function SharedReportPage() {
  const { token } = useParams<{ token: string }>();
  const path = `/shared/${encodeURIComponent(token)}`;
  const query = useQuery({
    queryKey: ['shared', token],
    queryFn: async () => (await api<{ report: SharedReport }>('GET', path)).report,
    // the server counts views. coming back to the tab isn't another one.
    staleTime: Infinity,
  });
  return (
    <main className="mx-auto max-w-4xl px-3 py-6 sm:px-6 sm:py-12">
      <Loaded query={query}>
        {(report) => (
          <>
            <div className="mb-5 flex justify-end">
              <a href={absolute(`/api/v1${path}/pdf`)} className={buttonClass()}>
                download pdf
              </a>
            </div>
            <Statement report={report} />
          </>
        )}
      </Loaded>
    </main>
  );
}
