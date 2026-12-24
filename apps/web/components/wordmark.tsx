import clsx from 'clsx';

export const Wordmark = ({ className }: { className?: string }) => (
  <span className={clsx('font-heading font-bold tracking-tight', className)}>
    <span className="marked px-0.5">workra</span>
  </span>
);
