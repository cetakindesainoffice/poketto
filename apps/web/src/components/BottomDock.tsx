import { ChartPie, House, Plus, Shapes, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type TabKey = 'home' | 'report' | 'categories' | 'account';

interface BottomDockProps {
  active: TabKey;
  onNavigate: (tab: TabKey) => void;
  onAdd: () => void;
}

interface DockButtonProps {
  active: boolean;
  label: string;
  Icon: LucideIcon;
  onClick: () => void;
}

function DockButton({ active, label, Icon, onClick }: DockButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[10px] font-semibold transition-colors ${
        active ? 'text-plum' : 'text-ink-3 hover:text-plum'
      }`}
    >
      <span
        className={`grid h-8 w-12 place-items-center rounded-full transition-colors ${
          active ? 'bg-accent-soft' : 'bg-transparent'
        }`}
      >
        <Icon className="size-[21px]" aria-hidden strokeWidth={active ? 2.3 : 2} />
      </span>
      <span className="leading-none">{label}</span>
    </button>
  );
}

/**
 * Floating bottom navigation shared by Web and Mobile (5 slots):
 * Beranda · Laporan · + (FAB) · Kategori · Akun.
 */
export function BottomDock({ active, onNavigate, onAdd }: BottomDockProps) {
  return (
    <nav
      aria-label="Navigasi utama"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(env(safe-area-inset-bottom)+12px)]"
    >
      <div className="pointer-events-auto grid w-full max-w-[440px] grid-cols-5 items-end rounded-[28px] border border-white/70 bg-card/95 px-1.5 pb-1.5 pt-2 shadow-float backdrop-blur-md">
        <DockButton active={active === 'home'} label="Beranda" Icon={House} onClick={() => onNavigate('home')} />
        <DockButton active={active === 'report'} label="Laporan" Icon={ChartPie} onClick={() => onNavigate('report')} />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onAdd}
            aria-label="Tambah transaksi"
            className="-mt-8 grid size-14 place-items-center rounded-full bg-plum text-white shadow-fab transition-transform active:scale-95 hover:bg-plum-deep"
          >
            <Plus className="size-7" strokeWidth={2.5} aria-hidden />
          </button>
        </div>
        <DockButton
          active={active === 'categories'}
          label="Kategori"
          Icon={Shapes}
          onClick={() => onNavigate('categories')}
        />
        <DockButton active={active === 'account'} label="Akun" Icon={UserRound} onClick={() => onNavigate('account')} />
      </div>
    </nav>
  );
}
