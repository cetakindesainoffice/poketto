type Tone = 'plum' | 'rose' | 'mint';

const TONE_COLORS: Record<Tone, string> = {
  plum: '#4A2545',
  rose: '#C84B63',
  mint: '#2BA88A',
};

interface GaugeDialProps {
  /** 0..1 */
  value: number;
  title: string;
  caption: string;
  badge?: string;
  tone?: Tone;
  tickCount?: number;
}

const SIZE = 240;
const CENTER = SIZE / 2;
const OUTER = 106;
const INNER = 88;
const START_ANGLE = 135;
const SWEEP = 270;

/**
 * Radial tick gauge ("Financial Report" dial). Uses discrete ticks instead of
 * a continuous arc so the reading stays legible at small sizes and with
 * colour-vision deficiencies (active ticks also grow slightly).
 */
export function GaugeDial({
  value,
  title,
  caption,
  badge,
  tone = 'plum',
  tickCount = 44,
}: GaugeDialProps) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  const activeColor = TONE_COLORS[tone];
  const ticks: Array<{ x1: number; y1: number; x2: number; y2: number; active: boolean; key: number }> = [];

  for (let i = 0; i < tickCount; i += 1) {
    const ratio = i / (tickCount - 1);
    const angle = ((START_ANGLE + ratio * SWEEP) * Math.PI) / 180;
    const active = ratio <= clamped + 0.0001;
    const outer = OUTER;
    const inner = active ? INNER - 3 : INNER + 2;
    ticks.push({
      key: i,
      x1: CENTER + inner * Math.cos(angle),
      y1: CENTER + inner * Math.sin(angle),
      x2: CENTER + outer * Math.cos(angle),
      y2: CENTER + outer * Math.sin(angle),
      active,
    });
  }

  return (
    <div className="relative mx-auto w-full max-w-[248px]" role="img" aria-label={`${title}: ${caption}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-auto w-full">
        {ticks.map((tick) => (
          <line
            key={tick.key}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke={tick.active ? activeColor : '#E8E0E4'}
            strokeWidth={tick.active ? 5 : 4}
            strokeLinecap="round"
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 pb-2 text-center">
        {badge ? (
          <span
            className="mb-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
            style={{ backgroundColor: `${activeColor}1A`, color: activeColor }}
          >
            {badge}
          </span>
        ) : null}
        <span className="tabular-nums text-[21px] font-bold leading-tight tracking-tight text-ink">
          {title}
        </span>
        <span className="mt-1 max-w-[140px] text-[11px] font-medium leading-snug text-ink-3">
          {caption}
        </span>
      </div>
    </div>
  );
}
