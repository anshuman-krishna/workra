import clsx from 'clsx';

export type Look = 'solid' | 'line' | 'text';

export const buttonClass = (look: Look = 'line', className?: string) =>
  clsx(
    'inline-flex items-center justify-center whitespace-nowrap disabled:opacity-50',
    look === 'solid' && 'h-10 rounded bg-ink px-4 font-medium text-paper hover:opacity-85',
    look === 'line' && 'h-10 rounded border border-faded px-4 font-medium hover:bg-shade',
    look === 'text' && 'link min-h-6 text-sm',
    className,
  );
