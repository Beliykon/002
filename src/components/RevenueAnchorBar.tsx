interface RevenueAnchorBarProps {
  averageCheck: number;
  onAverageCheckChange: (value: number) => void;
  analyzedCount: number;
  rescuedCount: number;
}

function formatRub(amount: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.max(0, Math.round(amount))) + ' ₽';
}

export function RevenueAnchorBar({
  averageCheck,
  onAverageCheckChange,
  analyzedCount,
  rescuedCount,
}: RevenueAnchorBarProps) {
  const potentialInWork = analyzedCount * averageCheck;
  const savedRevenue = rescuedCount * averageCheck;

  return (
    <section
      aria-label="Счетчик спасенной выручки"
      className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
        <div className="flex items-center gap-3">
          <label
            htmlFor="avg-check-input"
            className="text-xs font-semibold text-slate-600 whitespace-nowrap"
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
              className="w-32 pl-3 pr-7 py-1.5 text-sm font-semibold font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white tabular-nums"
            />
            <span className="absolute right-2.5 text-xs font-mono text-slate-400 pointer-events-none">
              ₽
            </span>
          </div>
        </div>

        <div className="hidden sm:block h-5 w-px bg-slate-200" aria-hidden="true" />

        <div className="flex items-baseline gap-2">
          <span className="text-xs text-slate-500">В разборе:</span>
          <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
            {analyzedCount} лид. ({formatRub(potentialInWork)})
          </span>
        </div>
      </div>

      <div className="flex items-baseline gap-2.5">
        <span className="text-xs font-medium text-slate-500">Спасенная выручка:</span>
        <span className="text-base font-bold text-emerald-700 font-mono tabular-nums">
          {formatRub(savedRevenue)}
        </span>
        <span className="text-xs text-slate-400 tabular-nums">
          ({rescuedCount} возвращ.)
        </span>
      </div>
    </section>
  );
}
