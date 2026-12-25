'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { ApiError, messageOf } from '@/lib/api';
import { buttonClass, type Look } from './button-class';

export function Button({
  look,
  className,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { look?: Look }) {
  return <button type={type} className={buttonClass(look, className)} {...props} />;
}

// deleting takes two clicks on the same spot instead of a dialog.
export function ConfirmButton({
  children,
  sure = 'really?',
  onConfirm,
  ...props
}: Omit<ComponentProps<typeof Button>, 'onClick'> & { sure?: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  return (
    <Button
      {...props}
      className={clsx(props.className, armed && 'font-semibold text-bad')}
      onClick={() => {
        setArmed(!armed);
        if (armed) onConfirm();
      }}
    >
      {armed ? sure : children}
    </Button>
  );
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: ReactNode;
  hideLabel?: boolean;
  wrap?: string;
}

const control =
  'w-full rounded border border-faded bg-sheet px-3 text-ink placeholder:text-faded aria-[invalid=true]:border-bad';

function useField({ label, error, hint, hideLabel, wrap }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return {
    control: {
      id,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': note ? `${id}-note` : undefined,
    },
    render: (input: ReactNode) => (
      <div className={wrap}>
        <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-medium'}>
          {label}
        </label>
        {input}
        {note && (
          <p
            id={`${id}-note`}
            role={error ? 'alert' : undefined}
            className={clsx('mt-1 text-sm', error ? 'text-bad' : 'text-faded')}
          >
            {note}
          </p>
        )}
      </div>
    ),
  };
}

export function Input({
  label,
  error,
  hint,
  hideLabel,
  wrap,
  className,
  ...props
}: FieldProps & ComponentProps<'input'>) {
  const field = useField({ label, error, hint, hideLabel, wrap });
  return field.render(
    <input {...field.control} className={clsx(control, 'h-10', className)} {...props} />,
  );
}

export function TextArea({
  label,
  error,
  hint,
  hideLabel,
  wrap,
  className,
  ...props
}: FieldProps & ComponentProps<'textarea'>) {
  const field = useField({ label, error, hint, hideLabel, wrap });
  return field.render(
    <textarea rows={3} {...field.control} className={clsx(control, 'py-2', className)} {...props} />,
  );
}

export function Select({
  label,
  error,
  hint,
  hideLabel,
  wrap,
  className,
  ...props
}: FieldProps & ComponentProps<'select'>) {
  const field = useField({ label, error, hint, hideLabel, wrap });
  return field.render(
    <select {...field.control} className={clsx(control, 'h-10 pr-2', className)} {...props} />,
  );
}

// the answer to a press can be a screen away from the button. this goes there, clear of the edge
// and of the clock, which stays at the bottom of a phone and at the top of anything wider.
const show = (answer: HTMLElement | null) => answer?.scrollIntoView({ block: 'nearest' });
export const intoView = (className: string) => ({
  ref: show,
  className: clsx('scroll-my-5 max-sm:scroll-mb-20 sm:scroll-mt-20', className),
});

export function FormError({ children, error }: { children?: string; error?: Error | null }) {
  const problem = error ? messageOf(error) : children;
  return problem ? (
    <p role="alert" {...intoView('border-l-2 border-bad pl-3 text-bad')}>
      {problem}
    </p>
  ) : null;
}

// mounted means open.
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      className="m-auto max-h-[92dvh] w-[min(34rem,calc(100vw-1.5rem))] scroll-pb-24 overflow-y-auto rounded border border-rule bg-sheet p-0 text-ink shadow-lifted backdrop:bg-[rgb(10_16_22/0.45)]"
    >
      <div className="p-5 sm:p-7">
        <div className="mb-5 flex items-baseline justify-between gap-4">
          <h2 id={id}>{title}</h2>
          <Button look="text" onClick={onClose}>
            close
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

// the buttons under a long form. where it doesn't fit they stay in sight, and it fades out behind
// them.
export const DialogActions = ({ children }: { children: ReactNode }) => (
  <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-between gap-4 bg-sheet px-5 pb-5 pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-4 before:bg-gradient-to-t before:from-sheet sm:-mx-7 sm:-mb-7 sm:px-7 sm:pb-7">
    {children}
  </div>
);

export function PageHead({
  title,
  lead,
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div>
        <h1>{title}</h1>
        {lead && <p className="mt-2 max-w-[60ch] text-faded">{lead}</p>}
      </div>
      {children && <div className="flex flex-wrap items-end gap-3">{children}</div>}
    </div>
  );
}

// where a link ends that used to lead into a room, or never did.
export const DeadEnd = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="max-w-[60ch]">
    <PageHead title={title} />
    <p>{children}</p>
    <Link href="/rooms" className={buttonClass('line', 'mt-8')}>
      your rooms
    </Link>
  </div>
);

export function Section({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      <div className="flex items-baseline justify-between gap-4 border-b border-ink pb-2">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

// for tables that are wider than a phone. it takes focus, so the arrow keys scroll it too.
export const Wide = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="region" aria-label={label} tabIndex={0} className="overflow-x-auto">
    {children}
  </div>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="max-w-[60ch] py-5 text-faded">{children}</p>
);

export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  // when the answer turns into a no, what was loaded before it isn't theirs to see any more.
  const refused = query.error instanceof ApiError && [403, 404].includes(query.error.status);
  if (query.data !== undefined && !refused) return children(query.data);
  if (query.isError) {
    return (
      <div role="alert" className="py-5">
        {messageOf(query.error)}.{' '}
        <Button look="text" onClick={() => void query.refetch()}>
          try again
        </Button>
      </div>
    );
  }
  const trouble = query.isPaused
    ? 'no connection. this loads by itself once there is one'
    : query.failureReason && `${messageOf(query.failureReason)}. trying again`;
  return (
    <p role="status" className="py-5 text-faded">
      {trouble ?? 'loading'}
    </p>
  );
}

export function CopyButton({ text, children = 'copy' }: { text: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true));
      }}
    >
      {copied ? 'copied' : children}
    </Button>
  );
}
