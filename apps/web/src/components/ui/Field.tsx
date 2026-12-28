import type { ReactNode } from 'react';

export const inputClass =
  'h-12 w-full rounded-2xl border border-line bg-card px-4 text-[15px] text-ink placeholder:text-ink-3 transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-card-soft disabled:text-ink-2';

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
  className?: string;
}

export function Field({ label, htmlFor, hint, error, children, className = '' }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-ink-2">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-rose">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-3">{hint}</p>
      ) : null}
    </div>
  );
}

interface SegmentedProps<T extends string> {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex rounded-full bg-pill p-1 ${className}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={`min-h-11 flex-1 rounded-full font-semibold transition-colors ${
              size === 'sm' ? 'px-2 text-[11px]' : 'px-2.5 text-[12px]'
            } ${
              active ? 'bg-card text-plum shadow-[0_2px_8px_rgba(24,20,24,0.08)]' : 'text-ink-2 hover:text-plum'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
