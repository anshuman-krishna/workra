'use client';

import { useQuery } from '@tanstack/react-query';
import {
  addDays,
  daysBetween,
  MAX_REPORT_DAYS,
  toSharedReport,
  type NewReportShare,
  type ReportResponse,
  type ReportTopTask,
} from '@workra/shared';
import { useState } from 'react';
import { Statement } from '@/components/statement';
import {
  Button,
  CopyButton,
  Dialog,
  FormError,
  Input,
  Loaded,
  Section,
  Select,
  TextArea,
} from '@/components/ui';
import { api, download, query as params } from '@/lib/api';
import { dayOf, formatDuration, fullDay, plural, relativeDay, shortDay, today, zone } from '@/lib/format';
import { monthEnd, previousMonth } from '@/lib/heat';
import {
  draftText,
  hoursQuery,
  meQuery,
  reportQuery,
  sharesQuery,
  useAction,
} from '@/lib/queries';
import { useRoom } from '@/lib/room';

export default function ReportPage() {
  const { room } = useRoom();
  const now = today();
  const thisMonth = `${now.slice(0, 7)}-01`;
  const [range, setRange] = useState({ from: thisMonth, to: now });
  const [who, setWho] = useState('');
  const { data: hours = [] } = useQuery(hoursQuery(room.id));
  const days = daysBetween(range.from, range.to);
  const valid = days >= 1 && days <= MAX_REPORT_DAYS;
  const query = useQuery({
    ...reportQuery(room.id, range.from, range.to, who || undefined),
    enabled: valid,
  });

  const presets = [
    ['this month', { from: thisMonth, to: now }],
    ['last month', { from: previousMonth(now), to: monthEnd(previousMonth(now)) }],
    ['last 30 days', { from: addDays(now, -29), to: now }],
  ] as const;

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end gap-3">
        <Input
          label="from"
          type="date"
          value={range.from}
          max={range.to}
          onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })}
        />
        <Input
          label="to"
          type="date"
          value={range.to}
          min={range.from}
          onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })}
        />
        {hours.length > 1 && (
          <Select label="whose time" value={who} onChange={(e) => setWho(e.target.value)} wrap="w-44">
            <option value="">everybody&apos;s</option>
            {hours.map(({ user }) => (
              <option key={user.id} value={user.id}>
                {user.displayName}
              </option>
            ))}
          </Select>
        )}
        <div className="flex h-10 items-center gap-4 sm:ml-3">
          {presets.map(([label, preset]) => (
            <Button key={label} look="text" onClick={() => setRange(preset)}>
              {label}
            </Button>
          ))}
        </div>
      </div>
      {valid ? (
        <Loaded query={query}>
          {(report) => <Report key={`${range.from} ${range.to} ${who}`} report={report} />}
        </Loaded>
      ) : (
        <p role="alert" className="text-bad">
          {days < 1 ? 'the first day comes after the last one.' : `at most ${MAX_REPORT_DAYS} days at a time.`}
        </p>
      )}
    </>
  );
}

function Report({ report }: { report: ReportResponse }) {
  const { room } = useRoom();
  const { data: me } = useQuery(meQuery);
  const { from, to } = report.range;
  const range = { from, to, tz: zone(), userId: report.person?.id };
  // until it's edited, the paragraph follows the numbers.
  const [edited, setEdited] = useState<string>();
  const note = edited ?? report.summary.narrative;
  const [amounts, setAmounts] = useState(true);
  const [sharing, setSharing] = useState(false);
  const includeAmounts = amounts && report.billing !== null;

  const pdf = useAction(() => download('POST', `/rooms/${room.id}/report/pdf`, { ...range, note }));
  const csv = useAction(() => download('GET', `/rooms/${room.id}/report.csv${params(range)}`));
  const draft = useAction(() => draftText(`/rooms/${room.id}/report/draft`, range), {
    done: setEdited,
  });

  return (
    <div className="grid grid-cols-1 items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-6 lg:order-last">
        <div className="flex flex-wrap gap-3">
          <Button look="solid" onClick={() => pdf.mutate()} disabled={pdf.isPending}>
            download pdf
          </Button>
          <Button onClick={() => csv.mutate()} disabled={csv.isPending}>
            csv
          </Button>
          {room.role === 'owner' && <Button onClick={() => setSharing(true)}>share a link</Button>}
        </div>
        <TextArea
          label="the paragraph at the top"
          rows={7}
          maxLength={2000}
          value={note}
          onChange={(e) => setEdited(e.target.value)}
        />
        {me?.drafting && (
          <div>
            <Button look="text" onClick={() => draft.mutate()} disabled={draft.isPending}>
              {draft.isPending ? 'drafting' : 'draft it with a language model'}
            </Button>
            <p className="mt-1 text-sm text-faded">
              sends the name, the entries and the finished tasks of this room for these dates to the
              model. read the draft before you use it.
            </p>
          </div>
        )}
        {report.billing ? (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4"
              checked={amounts}
              onChange={(e) => setAmounts(e.target.checked)}
            />
            show amounts here
          </label>
        ) : (
          room.role === 'owner' && (
            <p className="text-sm text-faded">set a rate in settings to get amounts.</p>
          )
        )}
        {report.topTasks.length > 0 && <ByTask tasks={report.topTasks} />}
        {room.role === 'owner' && <Shares />}
      </div>
      <Statement report={toSharedReport(report, { note, includeAmounts })} />
      {sharing && (
        <ShareDialog
          range={range}
          person={report.person?.displayName}
          note={note}
          hasAmounts={report.billing !== null}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}

// for whoever prices the next job. it stays off the statement.
const ByTask = ({ tasks }: { tasks: ReportTopTask[] }) => (
  <Section title="by task">
    <table className="figures w-full">
      <tbody>
        {tasks.map((t) => (
          <tr key={t.taskId} className="border-b border-rule align-baseline">
            <th scope="row" className="py-2.5 pr-3 text-left font-normal">
              {t.title}
            </th>
            <td className="whitespace-nowrap py-2.5 text-right">{formatDuration(t.totalDuration)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </Section>
);

function ShareDialog({
  range,
  person,
  note,
  hasAmounts,
  onClose,
}: {
  range: { from: string; to: string; tz: string; userId?: string };
  person?: string;
  note: string;
  hasAmounts: boolean;
  onClose: () => void;
}) {
  const { room } = useRoom();
  const [days, setDays] = useState('30');
  const [includeAmounts, setIncludeAmounts] = useState(false);
  const [made, setMade] = useState<NewReportShare>();
  const create = useAction(
    () =>
      api<{ share: NewReportShare }>('POST', `/rooms/${room.id}/shares`, {
        ...range,
        note,
        includeAmounts,
        expiresInDays: Number(days),
      }),
    { done: ({ share }) => setMade(share), quiet: true },
  );
  return (
    <Dialog title="share a link" onClose={onClose}>
      {made ? (
        <div role="status">
          <p className="mb-4">
            anyone with this link can read the report until {fullDay(dayOf(made.expiresAt))}, without
            an account. it is only shown now.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 truncate font-sans" data-testid="share-url">
              {made.url}
            </code>
            <CopyButton text={made.url}>copy the link</CopyButton>
          </div>
        </div>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <p>
            a copy of the report as it stands, {shortDay(range.from)} to {shortDay(range.to)}
            {person && `, only the time of ${person}`}. later changes to the entries do not reach it.
          </p>
          <FormError error={create.error} />
          <Select label="works for" value={days} onChange={(e) => setDays(e.target.value)}>
            <option value="7">a week</option>
            <option value="30">30 days</option>
            <option value="90">90 days</option>
          </Select>
          {hasAmounts && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-4"
                checked={includeAmounts}
                onChange={(e) => setIncludeAmounts(e.target.checked)}
              />
              include rates and amounts
            </label>
          )}
          <Button type="submit" look="solid" disabled={create.isPending}>
            make the link
          </Button>
        </form>
      )}
    </Dialog>
  );
}

function Shares() {
  const { room } = useRoom();
  const { data } = useQuery(sharesQuery(room.id));
  const revoke = useAction((id: string) => api('DELETE', `/rooms/${room.id}/shares/${id}`), {
    done: 'that link is dead now',
  });
  if (!data || data.length === 0) return null;
  return (
    <Section title="links out there">
      <ul>
        {data.map((s) => (
          <li key={s.id} className="border-b border-rule py-3">
            <div className="flex justify-between gap-4">
              <span>
                {shortDay(s.from)} to {shortDay(s.to)}
                {s.person && `, ${s.person}`}
              </span>
              <Button look="text" onClick={() => revoke.mutate(s.id)}>
                turn off
              </Button>
            </div>
            <p className="text-sm text-faded">
              {s.includeAmounts ? 'with amounts, ' : ''}
              {s.viewCount === 0
                ? 'not opened yet'
                : `opened ${plural(s.viewCount, 'time')}, last ${relativeDay(dayOf(s.lastViewedAt ?? s.createdAt))}`}
              , ends {relativeDay(dayOf(s.expiresAt))}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
