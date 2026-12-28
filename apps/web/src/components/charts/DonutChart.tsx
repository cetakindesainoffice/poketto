interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: readonly DonutSlice[];
  centerTitle: string;
  centerCaption: string;
  size?: number;
  thickness?: number;
}

export function DonutChart({
  slices,
  centerTitle,
  centerCaption,
  size = 168,
  thickness = 22,
}: DonutChartProps) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;
  const gap = slices.length > 1 ? Math.min(4, circumference * 0.008) : 0;

  let offset = 0;
  const arcs =
    total > 0
      ? slices.map((slice) => {
          const fraction = slice.value / total;
          const length = fraction * circumference;
          const visible = Math.max(length - gap, 0.5);
          const arc = (
            <circle
              key={slice.label}
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth={thickness}
              strokeDasharray={`${visible} ${circumference - visible}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${center} ${center})`}
              className="transition-[stroke-dasharray,stroke-dashoffset] duration-500"
            />
          );
          offset += length;
          return arc;
        })
      : [];

  const ariaLabel =
    total > 0
      ? `${centerCaption}: ${slices.map((s) => `${s.label} ${Math.round((s.value / total) * 100)}%`).join(', ')}`
      : `${centerCaption}: belum ada data`;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel}>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--color-card-soft)"
          strokeWidth={thickness}
        />
        {arcs}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
        <span className="tabular-nums text-[17px] font-bold leading-tight tracking-tight text-ink">
          {centerTitle}
        </span>
        <span className="mt-0.5 text-[11px] font-medium text-ink-3">{centerCaption}</span>
      </div>
    </div>
  );
}
