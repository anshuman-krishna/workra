import { lineAmount, taxOn, type SharedReport } from '@workra/shared';
import Image, { type StaticImageData } from 'next/image';
import type { ReactNode } from 'react';
import { Enter } from '@/components/enter';
import { Here } from '@/components/here';
import { Statement } from '@/components/statement';
import { Stop, Story } from '@/components/story';
import { WhoSeesWhat } from '@/components/who-sees-what';
import { Wordmark } from '@/components/wordmark';
import room from './pictures/room.webp';
import roomDark from './pictures/room-dark.webp';
import today from './pictures/today.webp';
import todayDark from './pictures/today-dark.webp';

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

// the clients on the doors
const NAMES = ['Night school', 'Olive press', 'Harbour ferries'] as const;

const SOURCE = 'https://github.com/anshuman-krishna/workra';

// on a phone only the left of it, in a size one can still read
const FRAME =
  'h-auto w-full border border-rule max-sm:aspect-[4/5] max-sm:object-cover max-sm:object-left-top';

const Screenshot = ({ day, night, alt }: { day: StaticImageData; night: StaticImageData; alt: string }) => (
  <>
    <Image src={day} alt={alt} className={`by-day ${FRAME}`} />
    <Image src={night} alt={alt} className={`by-night ${FRAME}`} />
  </>
);

const Part = ({ title, text, children }: { title: string; text: ReactNode; children: ReactNode }) => (
  <section className="border-t border-rule py-16 sm:py-24">
    <div className="mb-8 max-w-[60ch] sm:mb-10">
      <h2 className="!text-3xl">{title}</h2>
      <p className="mt-3 text-lg text-faded">{text}</p>
    </div>
    {children}
  </section>
);

const Typed = ({ label, children }: { label: string; children: string }) => (
  <div className="min-w-0">
    <p className="mb-2">{label}</p>
    <pre className="overflow-x-auto border border-rule bg-sheet p-4 text-sm leading-6" tabIndex={0} aria-label={label}>
      <code>{children}</code>
    </pre>
  </div>
);

export default function Home() {
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-10 flex items-baseline justify-between px-5 py-6 min-[861px]:px-[9vw]">
        <span className="text-2xl leading-none">
          <Wordmark />
        </span>
        <a className="link" href={SOURCE}>
          source code
        </a>
      </header>
      <main>
        <Story names={NAMES} sheet={<Statement report={example()} />}>
          <Stop opening>
            <h1 className="max-w-[12ch] !text-[clamp(2.1rem,9.4vw,2.9rem)] !leading-[1.04] min-[861px]:!text-[clamp(2.6rem,min(5vw,9vh),4.6rem)]">
              one room per client, one statement at the end
            </h1>
            <p className="mb-8 mt-6 max-w-[40ch] text-lg min-[861px]:max-w-[min(40ch,38vw)]">
              workra keeps the hours, tasks, files and messages of a client in one place. when it is
              time to bill, the statement is already written.
            </p>
            <Enter />
          </Stop>
          <Stop title="the clock">
            <p>
              say what you are about to do, then start. it runs on the server, so a closed laptop does
              not lose it. if you forget to stop, put in when you really did.
            </p>
            <Here className="mt-4" />
          </Stop>
          <Stop title="the room">
            <p>
              tasks, files with their versions, dates and a chat, for you, the people you work with and
              the client. each sees what their role allows.
            </p>
          </Stop>
          <Stop title="the end of the month">
            <p>
              a pdf, a csv, or a link that shows one report to someone without an account and stops
              working on the day you choose.
            </p>
          </Stop>
        </Story>
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <p className="pb-16 pt-6 text-sm text-faded sm:pb-24">
            an example. Ines, the ferries, the hours and the other names on the doors are made up.
          </p>
          <Part
            title="one page for the day"
            text="a running clock is the wide yellow bar on top, so it is hard to forget. below are what you did today, what is coming up and what the others did in your rooms."
          >
            <Screenshot
              day={today}
              night={todayDark}
              alt="the start page: a running clock on top, the log of the day, what is coming up, the hours of this week and what the others did"
            />
          </Part>
          <Part
            title="one place for the client"
            text="what is open, what happened, what is due and who is in it. whoever works with you starts their own clock here, and the client can ask in the chat instead of in a fourth app."
          >
            <Screenshot
              day={room}
              night={roomDark}
              alt="the room of a client: open tasks, what happened, the hours of this week, dates and people"
            />
          </Part>
          <Part
            title="who sees what"
            text="the client is in the room as well, so this is one table in the code. the server goes by it on every call, and this page reads it too."
          >
            <WhoSeesWhat />
          </Part>
          <Part
            title="it runs on your own machine"
            text="two apps and a database behind one https address. what you and your clients put in stays there, unless you connect a storage service or a language model yourself."
          >
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <Typed label="to look around. needs node, and is gone when you stop it">
                {`git clone ${SOURCE}\ncd workra\nnpm install\nnpm run demo`}
              </Typed>
              <Typed label="to keep. needs docker, and two secrets of your own">
                {'cp .env.example .env\ncp apps/api/.env.example apps/api/.env\ndocker compose up --build --detach --wait'}
              </Typed>
            </div>
          </Part>
          <Part title="what it does not do" text="better to know before you move in.">
            <ul className="max-w-[65ch] space-y-4 text-lg">
              <li>it is not an invoice. the statement has no number and no legal wording, it is what you attach to one.</li>
              <li>it sends no mail. invites and links to reports are yours to pass on.</li>
              <li>it runs as one process, for one freelancer or a handful of people, not for an agency with floors.</li>
            </ul>
            <div className="mt-12">
              <Enter />
            </div>
          </Part>
        </div>
      </main>
      <footer className="mx-auto max-w-5xl border-t border-rule px-5 py-8 text-sm text-faded sm:px-8">
        <a className="link" href={SOURCE}>
          source code
        </a>
      </footer>
    </>
  );
}
