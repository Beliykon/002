import { useEffect, useRef, useState } from 'react';
import { DealPulseEcg } from './DealPulseEcg';

interface RevenueAnchorBarProps {
  averageCheck: number;
  onAverageCheckChange: (value: number) => void;
  analyzedCount: number;
  rescuedCount: number;
  savedMarginRub?: number;
}

function formatRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(amount))) + ' ₽';
}

export function RevenueAnchorBar({
  averageCheck,
  onAverageCheckChange,
  analyzedCount,
  rescuedCount,
  savedMarginRub = 0,
}: RevenueAnchorBarProps) {
  const potentialInWork = analyzedCount * averageCheck;
  const targetSavedRevenue = rescuedCount * averageCheck + savedMarginRub;

  const [displayRevenue, setDisplayRevenue] = useState(targetSavedRevenue);
  const prevTargetRef = useRef(targetSavedRevenue);

  useEffect(() => {
    const startVal = prevTargetRef.current;
    const endVal = targetSavedRevenue;
    if (startVal === endVal) return;

    const startTime = performance.now();
    const duration = 550;
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayRevenue(Math.round(startVal + (endVal - startVal) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevTargetRef.current = endVal;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [targetSavedRevenue]);

  const pulseState: 'flat' | 'active' | 'warning' =
    targetSavedRevenue > 0 ? 'active' : analyzedCount > 0 ? 'warning' : 'flat';

  return (
    <section
      aria-label="Табло спасенной выручки"
      className="bg-[#0F172A] text-white border border-slate-800 rounded-xl px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
        <div className="flex items-center gap-3">
          <label
            htmlFor="avg-check-input"
            className="text-xs font-semibold text-slate-300 whitespace-nowrap"
          >
            Средний чек сделки
          </label>
          <div className="relative flex items-center">
            <input
              id="avg-check-input"
              type="number"
              min={0}
              step={1000}
              value={averageCheck || ''}
              onChange={(e) => {
                const num = Number(e.target.value);
                onAverageCheckChange(Number.isNaN(num) || num < 0 ? 0 : num);
              }}
              className="w-32 pl-3 pr-7 py-1.5 text-sm font-semibold font-mono text-white bg-slate-900 border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400 tabular-nums"
            />
            <span className="absolute right-2.5 text-xs font-mono text-slate-400 pointer-events-none">
              ₽
            </span>
          </div>
        </div>

        <div className="hidden sm:block h-5 w-px bg-slate-800" aria-hidden="true" />

        <div className="flex items-baseline gap-2">
          <span className="text-xs text-slate-400">В разборе:</span>
          <span className="text-sm font-semibold text-slate-100 font-mono tabular-nums">
            {analyzedCount} лид. ({formatRub(potentialInWork)})
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <div className="hidden md:flex items-center gap-2">
          <DealPulseEcg state={pulseState} width={88} height={24} />
        </div>

        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-medium text-slate-400">Спасенная выручка:</span>
          <span className="text-lg font-bold text-emerald-400 font-mono tabular-nums tracking-tight">
            {formatRub(displayRevenue)}
          </span>
          <span className="text-xs text-slate-400 tabular-nums">
            ({rescuedCount} возвращ.{savedMarginRub > 0 ? ` · +маржа` : ''})
          </span>
        </div>
      </div>
    </section>
  );
}
