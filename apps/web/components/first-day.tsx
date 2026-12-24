import Link from 'next/link';
import { buttonClass } from './button-class';
import { PageHead } from './ui';

export const FirstDay = () => (
  <div className="max-w-[60ch]">
    <PageHead title="start with a room" />
    <p>
      a room is one client. their hours, tasks, files and messages stay in it, and at the end of
      the month it prints a statement you can send them.
    </p>
    <div className="mt-8 flex flex-wrap gap-3">
      <Link href="/rooms?new" className={buttonClass('solid')}>
        make a room
      </Link>
      <Link href="/join" className={buttonClass()}>
        i was given a code
      </Link>
    </div>
  </div>
);
