import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Loader2, Search, Sparkles, Trash2 } from 'lucide-react';
import type {
  ChanceLevel,
  SavedAnalysisRecord,
  ScenarioId,
  TeamSummaryRequest,
  TeamSummaryResult,
} from '../types/reanimator';

interface HistoryViewProps {
  records: SavedAnalysisRecord[];
  onLoadRecord: (record: SavedAnalysisRecord) => void;
  onToggleRescued: (id: string) => void;
  onSelectWinningScenario: (id: string, winner: ScenarioId | 'custom') => void;
  onDeleteRecord: (id: string) => void;
  onGoToWorkspace: () => void;
}

const CHANNEL_LABEL: Record<string, string> = {
  wazzup: 'Wazzup',
  telegram: 'Telegram',
  max: 'MAX',
};

export function HistoryView({
  records,
  onLoadRecord,
  onToggleRescued,
  onSelectWinningScenario,
  onDeleteRecord,
  onGoToWorkspace,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [chanceFilter, setChanceFilter] = useState<'Все' | ChanceLevel>('Все');
  const [teamSummary, setTeamSummary] = useState<TeamSummaryResult | null>(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      if (chanceFilter !== 'Все' && rec.result.diagnosis.chanceLevel !== chanceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        rec.chatText.toLowerCase().includes(q) ||
        rec.result.diagnosis.verdict.toLowerCase().includes(q)
      );
    });
  }, [records, query, chanceFilter]);

  const abStats = useMemo(() => {
    const rescuedRecords = records.filter((r) => r.rescued);
    const withWinner = rescuedRecords.filter((r) => Boolean(r.winningScenario));
    const total = withWinner.length;
    const count = (id: ScenarioId | 'custom') =>
      withWinner.filter((r) => r.winningScenario === id).length;

    const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

    return {
      rescuedTotal: rescuedRecords.length,
      trackedTotal: total,
      v1: { count: count('expert_value'), pct: pct(count('expert_value')) },
      v2: { count: count('tension_release'), pct: pct(count('tension_release')) },
      v3: { count: count('eco_close'), pct: pct(count('eco_close')) },
      custom: { count: count('custom'), pct: pct(count('custom')) },
    };
  }, [records]);

  const handleGenerateTeamSummary = async () => {
    if (records.length < 2 || isSummaryLoading) return;
    setIsSummaryLoading(true);
    setSummaryError(null);
    try {
      const payload: TeamSummaryRequest = {
        records: records.slice(0, 25).map((r) => ({
          segment: r.segment,
          silenceBucket: r.silenceBucket,
          verdict: r.result.diagnosis.verdict,
          chanceLevel: r.result.diagnosis.chanceLevel,
          ropTip: r.result.ropTip,
        })),
      };
      const response = await fetch('/api/team-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as TeamSummaryResult & { error?: string };
      if (!response.ok || !data.mainPattern) {
        throw new Error(data.error ?? 'Не удалось сформировать сводный отчет.');
      }
      setTeamSummary(data);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Ошибка формирования отчета.');
    } finally {
      setIsSummaryLoading(false);
    }
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            История разборов и A/B-аналитика
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Отслеживайте, какой из 3 сценариев чаще возвращает ваших клиентов в диалог.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по вердикту или чату..."
              className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg w-64 focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            {(['Все', 'Высокий', 'Средний', 'Низкий'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setChanceFilter(level)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chanceFilter === level
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* A/B Аналитика сценариев */}
      {records.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              A/B-конверсия сценариев возврата
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              Отмечено спасенных: {abStats.rescuedTotal} · с указанием сценария:{' '}
              {abStats.trackedTotal}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            {[
              { label: '01. Через пользу', stat: abStats.v1 },
              { label: '02. Снятие напряжения', stat: abStats.v2 },
              { label: '03. Экологичное закрытие', stat: abStats.v3 },
              { label: 'Свой вариант', stat: abStats.custom },
            ].map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold text-slate-700">{item.label}</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {item.stat.pct}% ({item.stat.count})
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{ width: `${item.stat.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {records.length >= 2 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Сводный вердикт РОПа для планёрки
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Системный разбор повторяющихся ошибок менеджеров на основе {records.length}{' '}
                сохраненных диалогов
              </p>
            </div>
            <button
              type="button"
              disabled={isSummaryLoading}
              onClick={handleGenerateTeamSummary}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSummaryLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Собираю отчет...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Сформировать вердикт по отделу
                </>
              )}
            </button>
          </div>

          {summaryError ? <p className="text-xs text-red-700">{summaryError}</p> : null}

          {teamSummary ? (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-3 gap-5 text-sm">
              <div>
                <div className="text-xs font-semibold text-slate-500 mb-1">
                  Главная причина сливов
                </div>
                <p className="text-slate-900 leading-relaxed">{teamSummary.mainPattern}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500 mb-1">
                  Фокус отдела на неделю
                </div>
                <p className="text-slate-900 leading-relaxed">{teamSummary.weeklyFocus}</p>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500 mb-1">
                  Правило в скрипт
                </div>
                <p className="text-slate-900 leading-relaxed">{teamSummary.scriptFix}</p>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {records.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
          <h2 className="text-base font-bold text-slate-900">Пока нет разборов</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Разберите первый зависший диалог во вкладке «Реаниматор» — он автоматически
            сохранится здесь.
          </p>
          <button
            type="button"
            onClick={onGoToWorkspace}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
          >
            Перейти к разбору
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
          По этому фильтру ничего не найдено.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Дата</th>
                  <th className="py-3 px-4 whitespace-nowrap">Стек · Пауза</th>
                  <th className="py-3 px-4">Диагноз слива</th>
                  <th className="py-3 px-4 whitespace-nowrap">Шанс</th>
                  <th className="py-3 px-4 whitespace-nowrap">Статус и A/B</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((rec) => {
                  const chanceColor =
                    rec.result.diagnosis.chanceLevel === 'Высокий'
                      ? 'text-emerald-700'
                      : rec.result.diagnosis.chanceLevel === 'Средний'
                        ? 'text-amber-700'
                        : 'text-red-700';

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap align-top">
                        {formatDate(rec.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap align-top">
                        <div>
                          {rec.segment === 'b2b' ? 'B2B' : 'B2C'} ·{' '}
                          {CHANNEL_LABEL[rec.channel] ?? 'Wazzup'}
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          {rec.crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM'} ·{' '}
                          {rec.silenceBucket}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-md">
                        <div className="font-semibold text-slate-900">
                          {rec.result.diagnosis.verdict}
                        </div>
                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {rec.chatPreview}
                        </div>
                      </td>
                      <td
                        className={`py-3.5 px-4 text-xs font-bold whitespace-nowrap align-top ${chanceColor}`}
                      >
                        {rec.result.diagnosis.chanceLevel}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap align-top space-y-1.5">
                        <button
                          type="button"
                          onClick={() => onToggleRescued(rec.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                            rec.rescued
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          {rec.rescued ? 'Спасен' : 'Отметить'}
                        </button>

                        {rec.rescued ? (
                          <div>
                            <select
                              aria-label="Сработавший вариант"
                              value={rec.winningScenario ?? ''}
                              onChange={(e) => {
                                const val = e.target.value as ScenarioId | 'custom' | '';
                                if (val) onSelectWinningScenario(rec.id, val);
                              }}
                              className="text-xs bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-700"
                            >
                              <option value="">Какой вариант?</option>
                              <option value="expert_value">Вар. 1 (Польза)</option>
                              <option value="tension_release">Вар. 2 (Пересборка)</option>
                              <option value="eco_close">Вар. 3 (Закрытие)</option>
                              <option value="custom">Свой вариант</option>
                            </select>
                          </div>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadRecord(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                          >
                            Открыть
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Удалить разбор"
                            onClick={() => onDeleteRecord(rec.id)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
