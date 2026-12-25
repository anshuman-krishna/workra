import { formatMoney, type SharedReport } from '@workra/shared';
import { formatDuration, fullDay, shortDay, timeOf } from '@/lib/format';
import { Wide } from './ui';

const Details = ({ label, text }: { label: string; text: string }) => (
  <div>
    <p className="mb-1 text-sm text-faded">{label}</p>
    <p className="whitespace-pre-line">{text}</p>
  </div>
);

// the same page the pdf prints. used for the preview and for the link a client opens.
export function Statement({ report }: { report: SharedReport }) {
  const { billing, range, sessions } = report;
  const money = (minor: number) => (billing ? formatMoney(minor, billing.currency) : '');
  const rates = new Set(sessions.map((s) => s.rate).filter((r) => r !== null));
  const manyRates = rates.size > 1;
  const people = new Set(sessions.map((s) => s.who));
  const columns = 2 + (billing ? 1 : 0) + (manyRates ? 1 : 0);

  return (
    <article className="border border-rule bg-sheet px-5 py-8 sm:px-12 sm:py-12">
      <header className="mb-10">
        <h1>{report.roomName}</h1>
        <p className="mt-2 text-faded">
          {fullDay(range.from)} to {fullDay(range.to)},{' '}
          {report.person && `only the time of ${report.person}, `}prepared by {report.preparedBy}
        </p>
      </header>

      {billing && (billing.senderDetails || billing.clientDetails) && (
        <div className="mb-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
          {billing.senderDetails && <Details label="from" text={billing.senderDetails} />}
          {billing.clientDetails && <Details label="for" text={billing.clientDetails} />}
        </div>
      )}

      {report.note && <p className="mb-10 max-w-[65ch] whitespace-pre-line text-lg">{report.note}</p>}

      <Wide label="the hours">
        <table className="figures w-full">
          <thead>
            <tr className="border-b border-ink text-left text-sm">
              <th scope="col" className="w-28 py-2 font-medium max-sm:hidden">
                when
              </th>
              <th scope="col" className="py-2 font-medium">
                work
              </th>
              <th scope="col" className="py-2 text-right font-medium sm:w-20">
                time
              </th>
              {manyRates && (
                <th scope="col" className="py-2 pl-3 text-right font-medium sm:w-24">
                  rate
                </th>
              )}
              {billing && (
                <th scope="col" className="py-2 pl-3 text-right font-medium sm:w-28">
                  amount
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {sessions.map((s, i) => (
              <tr key={s.startTime + s.who} className="border-b border-rule align-baseline">
                <td className="py-3 pr-3 max-sm:hidden">
                  {s.day !== sessions[i - 1]?.day && shortDay(s.day)}
                  <span className="block text-sm text-faded">
                    {timeOf(s.startTime, range.tz)} to {timeOf(s.endTime, range.tz)}
                  </span>
                </td>
                <td className="py-3 pr-3 [overflow-wrap:anywhere]">
                  {/* no room for a column of its own on a phone. */}
                  <span className="block text-sm text-faded sm:hidden">
                    {shortDay(s.day)}, {timeOf(s.startTime, range.tz)} to {timeOf(s.endTime, range.tz)}
                  </span>
                  {s.intent}
                  {s.summary && <span className="block text-faded">{s.summary}</span>}
                  {people.size > 1 && <span className="block text-sm text-faded">{s.who}</span>}
                </td>
                <td className="whitespace-nowrap py-3 text-right">{formatDuration(s.duration)}</td>
                {manyRates && (
                  <td className="py-3 pl-3 text-right">{s.rate === null ? '' : money(s.rate)}</td>
                )}
                {billing && (
                  <td className="whitespace-nowrap py-3 pl-3 text-right">
                    {s.amount === null ? 'not billed' : money(s.amount)}
                  </td>
                )}
              </tr>
            ))}
            {sessions.length === 0 && (
              <tr>
                <td colSpan={columns + 1} className="py-6 text-faded">
                  no time in these dates.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            {billing && billing.taxPercent !== null && (
              <>
                <Sum label="before tax" columns={columns} value={money(billing.subtotal)} />
                <Sum label={`tax, ${billing.taxPercent}%`} columns={columns} value={money(billing.tax)} />
              </>
            )}
            <tr className="total font-semibold">
              <th scope="row" className="py-3 text-left font-semibold max-sm:hidden">
                total
              </th>
              <td className="py-3">
                <span className="sm:hidden">total</span>
              </td>
              <td className="whitespace-nowrap py-3 text-right">
                {formatDuration(report.summary.totalDuration)}
              </td>
              {manyRates && <td />}
              {billing && <td className="py-3 text-right">{money(billing.total)}</td>}
            </tr>
          </tfoot>
        </table>
      </Wide>

      {report.completedTasks.length > 0 && (
        <section className="mt-12">
          <h2 className="border-b border-ink pb-2">finished</h2>
          <ul>
            {report.completedTasks.map((t) => (
              <li key={t.title + t.completedAt} className="flex justify-between gap-4 border-b border-rule py-2.5">
                {t.title}
                <span className="shrink-0 text-faded">{shortDay(t.completedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-10 text-sm text-faded">times are {range.tz.replace('_', ' ')}.</p>
    </article>
  );
}

const Sum = ({ label, columns, value }: { label: string; columns: number; value: string }) => (
  <tr>
    <td className="max-sm:hidden" />
    <th scope="row" colSpan={columns - 1} className="py-1.5 text-right font-normal text-faded">
      {label}
    </th>
    <td className="py-1.5 text-right">{value}</td>
  </tr>
);
