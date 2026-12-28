import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}

/**
 * Responsive modal: bottom sheet on mobile, centered dialog on tablet/desktop.
 * Shared by Web and the Capacitor WebView so flows stay identical.
 */
export function Sheet({ open, onClose, title, description, children }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button
        type="button"
        aria-label="Tutup panel"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 animate-fade bg-ink/40 backdrop-blur-[2px]"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 flex max-h-[92dvh] w-full animate-sheet flex-col rounded-t-[28px] bg-card shadow-float sm:max-w-md sm:rounded-[28px]"
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-line sm:hidden" aria-hidden />
        <header className="flex items-start justify-between gap-2 px-5 pb-1 pt-3 sm:pt-5">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold leading-tight text-ink">{title}</h2>
            {description ? <p className="mt-1 text-[13px] leading-snug text-ink-2">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-1 grid size-11 shrink-0 place-items-center rounded-full text-ink-2 transition hover:bg-card-soft"
          >
            <X className="size-5" />
          </button>
        </header>
        <div className="overflow-y-auto overscroll-contain px-5 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-2 sm:pb-5">
          {children}
        </div>
      </section>
    </div>
  );
}
