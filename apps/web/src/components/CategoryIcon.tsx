import {
  Baby,
  Banknote,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  Coffee,
  Droplets,
  Dumbbell,
  Film,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  MoreHorizontal,
  PawPrint,
  Pill,
  PiggyBank,
  Plane,
  Receipt,
  Scale,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Store,
  Tag,
  TrendingUp,
  Utensils,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  tag: Tag,
  utensils: Utensils,
  coffee: Coffee,
  bus: Bus,
  car: Car,
  fuel: Fuel,
  receipt: Receipt,
  'shopping-bag': ShoppingBag,
  'shopping-cart': ShoppingCart,
  film: Film,
  'gamepad-2': Gamepad2,
  'heart-pulse': HeartPulse,
  pill: Pill,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  house: House,
  zap: Zap,
  droplets: Droplets,
  wifi: Wifi,
  smartphone: Smartphone,
  banknote: Banknote,
  briefcase: Briefcase,
  gift: Gift,
  'trending-up': TrendingUp,
  store: Store,
  'piggy-bank': PiggyBank,
  plane: Plane,
  shirt: Shirt,
  dumbbell: Dumbbell,
  baby: Baby,
  'paw-print': PawPrint,
  wrench: Wrench,
  scale: Scale,
  'more-horizontal': MoreHorizontal,
};

export function CategoryIcon({ name, className = 'size-5' }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Tag;
  return <Icon className={className} aria-hidden />;
}

interface CategoryTileProps {
  icon: string;
  type?: 'income' | 'expense';
  size?: 'sm' | 'md' | 'lg';
}

const TILE_SIZE = {
  sm: 'size-9',
  md: 'size-11',
  lg: 'size-12',
} as const;

export function CategoryTile({ icon, type = 'expense', size = 'md' }: CategoryTileProps) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-2xl ${
        type === 'income' ? 'bg-mint-soft text-mint-text' : 'bg-accent-soft text-accent'
      } ${TILE_SIZE[size]}`}
    >
      <CategoryIcon name={icon} className={size === 'sm' ? 'size-4' : 'size-5'} />
    </span>
  );
}
