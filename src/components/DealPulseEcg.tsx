interface DealPulseEcgProps {
  state: 'flat' | 'active' | 'warning';
  width?: number;
  height?: number;
}

export function DealPulseEcg({
  state,
  width = 112,
  height = 28,
}: DealPulseEcgProps) {
  const strokeColor =
    state === 'active' ? '#10b981' : state === 'warning' ? '#f59e0b' : '#475569';
  const pathD =
    state === 'flat'
      ? 'M0 14 L112 14'
      : 'M0 14 L22 14 L29 14 L34 6 L40 24 L46 3 L52 21 L57 14 L78 14 L84 9 L89 19 L94 14 L112 14';

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 112 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d={pathD}
        stroke="#1e293b"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={pathD}
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={state === 'active' ? 'ecg-pulse-active' : undefined}
      />
    </svg>
  );
}
