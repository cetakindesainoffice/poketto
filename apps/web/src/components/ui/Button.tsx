import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft-danger' | 'mint';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: 'bg-plum text-white shadow-[0_6px_16px_rgba(74,37,69,0.22)] hover:bg-plum-deep active:bg-plum-deep',
  secondary: 'bg-card-soft text-plum hover:bg-pill active:bg-pill',
  ghost: 'bg-transparent text-ink-2 hover:bg-card-soft',
  danger: 'bg-rose text-white hover:bg-[#b23f56] active:bg-[#b23f56]',
  'soft-danger': 'bg-rose-soft text-rose hover:bg-[#f7d9e0]',
  mint: 'bg-mint-soft text-mint-text hover:bg-[#d3ece5]',
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'min-h-11 px-3.5 text-[13px]',
  md: 'min-h-12 px-4 text-sm',
  lg: 'min-h-[52px] px-5 text-[15px]',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  icon,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition-colors disabled:opacity-50 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}
