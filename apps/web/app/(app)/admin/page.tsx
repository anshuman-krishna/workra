'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AdminRoom, AdminStats, AdminUser, Page } from '@workra/shared';
import { useState, type ReactNode } from 'react';
import { Button, Loaded, PageHead, Section } from '@/components/ui';
import { api } from '@/lib/api';
import { dayOf, fullDay } from '@/lib/format';

export default function AdminPage() {
  const stats = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: async () => (await api<{ stats: AdminStats }>('GET', '/admin/stats')).stats,
  });
  return (
    <>
      <PageHead title="admin" lead="counts and names. what is inside people's rooms stays there." />
      <Loaded query={stats}>
        {(s) => (
          <>
            <dl className="figures mb-14 grid grid-cols-2 gap-x-10 sm:grid-cols-5">
              {[
                ['people', s.userCount],
                ['rooms', s.roomCount],
                ['sessions', s.sessionCount],
                ['requests since start', s.requestsSinceBoot],
                ['errors since start', s.errorsSinceBoot],
              ].map(([label, n]) => (
                <div key={label} className="border-t border-ink py-3">
                  <dt className="text-sm text-faded">{label}</dt>
                  <dd className="font-heading text-2xl font-semibold">{n.toLocaleString('en-GB')}</dd>
                </div>
              ))}
            </dl>
            <div className="space-y-14">
              <Paged<AdminUser>
                title="people"
                path="/admin/users"
                columns={['name', 'email', 'role', 'since']}
                row={(u) => [u.name, u.email, u.role, fullDay(dayOf(u.createdAt))]}
              />
              <Paged<AdminRoom>
                title="rooms"
                path="/admin/rooms"
                columns={['name', 'people', 'since']}
                row={(r) => [r.name, r.memberCount, fullDay(dayOf(r.createdAt))]}
              />
            </div>
          </>
        )}
      </Loaded>
    </>
  );
}

function Paged<T extends { id: string }>({
  title,
  path,
  columns,
  row,
}: {
  title: string;
  path: string;
  columns: string[];
  row: (item: T) => ReactNode[];
}) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['admin', path, page],
    queryFn: () => api<Page<T>>('GET', `${path}?page=${page}`),
    placeholderData: keepPreviousData,
  });
  return (
    <Section title={title}>
      <Loaded query={query}>
        {({ items, pages, total }) => (
          <>
            <div className="overflow-x-auto">
              <table className="figures w-full">
                <thead>
                  <tr className="border-b border-rule text-left text-sm text-faded">
                    {columns.map((c) => (
                      <th key={c} scope="col" className="py-2 pr-6 font-normal">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className="border-b border-rule">
                      {row(item).map((value, i) => (
                        <td key={columns[i]} className="whitespace-nowrap py-2.5 pr-6">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="mt-4 flex items-center gap-4">
                <Button onClick={() => setPage(page - 1)} disabled={page <= 1}>
                  back
                </Button>
                <Button onClick={() => setPage(page + 1)} disabled={page >= pages}>
                  more
                </Button>
                <span className="text-faded">
                  page {page} of {pages}, {total} in all
                </span>
              </div>
            )}
          </>
        )}
      </Loaded>
    </Section>
  );
}
