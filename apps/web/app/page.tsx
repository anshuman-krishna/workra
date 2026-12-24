import { lineAmount, taxOn, type SharedReport } from '@workra/shared';
import { Enter } from '@/components/enter';
import { Statement } from '@/components/statement';
import { Wordmark } from '@/components/wordmark';

const RATE = 6500;
const TAX = 23;

const line = (
  day: string,
  from: string,
  to: string,
  intent: string,
  summary: string | null = null,
  billable = true,
): SharedReport['sessions'][number] => {
  const startTime = `${day}T${from}:00Z`;
  const endTime = `${day}T${to}:00Z`;
  const duration = Date.parse(endTime) - Date.parse(startTime);
  return {
    day,
    startTime,
    endTime,
    duration,
    who: 'Ines',
    intent,
    summary,
    task: null,
    billable,
    rate: billable ? RATE : null,
    amount: billable ? lineAmount(duration, RATE) : null,
  };
};

function example(): SharedReport {
  const sessions = [
    line('2026-11-02', '09:10', '10:40', 'date picker on small screens', 'native picker on phones, ours on desktop.'),
    line('2026-11-03', '14:00', '14:25', 'call about the winter timetable', null, false),
    line('2026-11-04', '09:05', '11:50', 'read the timetable from their spreadsheet', 'takes the file as it is, merged cells and all.'),
    line('2026-11-05', '13:30', '15:45', 'what to show when a sailing is full', 'offers the next two instead of a dead end.'),
  ];
  const billed = sessions.filter((s) => s.amount !== null);
  const subtotal = billed.reduce((sum, s) => sum + (s.amount ?? 0), 0);
  const tax = taxOn(subtotal, TAX);
  return {
    roomName: 'Harbour ferries website',
    preparedBy: 'Ines Duarte',
    range: { from: '2026-11-01', to: '2026-11-07', tz: 'UTC', days: 7 },
    note: '',
    summary: {
      totalDuration: sessions.reduce((sum, s) => sum + s.duration, 0),
      sessionCount: sessions.length,
      taskCompletedCount: 0,
      activeDays: sessions.length,
    },
    sessions,
    completedTasks: [],
    billing: {
      currency: 'EUR',
      billableDuration: billed.reduce((sum, s) => sum + s.duration, 0),
      subtotal,
      taxPercent: TAX,
      tax,
      total: subtotal + tax,
      clientDetails: 'Harbour Ferries Lda\nCais das Colunas 4\n1100-148 Lisboa',
      senderDetails: 'Ines Duarte\nRua das Flores 12\n4050-262 Porto',
    },
    generatedAt: '2026-11-07T18:00:00Z',
  };
}

const PARTS = [
  ['the clock', 'say what you are about to do, then start. it runs on the server, so a closed laptop does not lose it. if you forget to stop, put in when you really did.'],
  ['by hand', 'add or correct an entry any time. every change to logged time is kept, with who made it and what it said before.'],
  ['the room', 'tasks, files with their versions, dates and a chat, for you, the people you work with and the client. each sees what their role allows.'],
  ['the end of the month', 'a pdf, a csv, or a link that shows one report to someone without an account and stops working on the day you choose.'],
] as const;

export default function Home() {
  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8">
      <header className="py-6 text-2xl leading-none">
        <Wordmark />
      </header>
      <main>
        <div className="max-w-2xl pb-14 pt-10 sm:pb-20 sm:pt-20">
          <h1 className="!text-[clamp(1.6rem,7.6vw,2.25rem)] sm:!text-6xl sm:!leading-[1.05]">
            one room per client,
            <br /> one statement
            <br /> at the end
          </h1>
          <p className="mb-8 mt-6 max-w-[52ch] text-lg">
            workra keeps the hours, tasks, files and messages of a client in one place. when it is
            time to bill, the statement is already written.
          </p>
          <Enter />
        </div>
        <figure>
          <Statement report={example()} />
          <figcaption className="mt-3 text-sm text-faded">
            an example. Ines, the ferries and the hours are made up.
          </figcaption>
        </figure>
        <dl className="my-20 border-t border-ink">
          {PARTS.map(([term, text]) => (
            <div key={term} className="grid gap-x-8 border-b border-rule py-5 sm:grid-cols-[14rem_1fr]">
              <dt className="font-heading text-lg font-semibold">{term}</dt>
              <dd className="max-w-[60ch]">{text}</dd>
            </div>
          ))}
        </dl>
      </main>
      <footer className="border-t border-rule py-8 text-sm text-faded">
        <a className="link" href="https://github.com/anshuman-krishna/workra">
          source code
        </a>
      </footer>
    </div>
  );
}
