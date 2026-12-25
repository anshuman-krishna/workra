import type { ActivityCategory, PublicActivity } from '@workra/shared';
import Link from 'next/link';
import { dayOf, relativeDay, timeOf } from '@/lib/format';

const TAB: Record<ActivityCategory, string> = {
  session: 'time',
  task: 'tasks',
  file: 'files',
  room: 'people',
  chat: 'chat',
  event: 'calendar',
};

interface Row extends PublicActivity {
  roomId: string;
  roomName?: string;
}

// who did what, and a way to go and look.
export const ActivityList = ({ rows }: { rows: Row[] }) => (
  <ol>
    {rows.map((row) => {
      const tab = row.type === 'report_shared' ? 'report' : TAB[row.category];
      return (
        <li key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-rule py-3">
          <div className="min-w-0 break-words">
            <p>
              <span className="font-medium">{row.user.displayName}</span> {row.title}
            </p>
            {row.subtitle && (
              <p className="text-faded">
                <Link href={`/rooms/${row.roomId}/${tab}`} className="hover:underline">
                  {row.subtitle}
                </Link>
              </p>
            )}
            {row.roomName && <p className="text-sm text-faded">{row.roomName}</p>}
          </div>
          <span className="figures text-right text-sm leading-6 text-faded">
            {relativeDay(dayOf(row.createdAt))}
            <span className="block">{timeOf(row.createdAt)}</span>
          </span>
        </li>
      );
    })}
  </ol>
);
