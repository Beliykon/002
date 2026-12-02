import { useRef, useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, Loader2, Sparkles } from 'lucide-react';
import { DEMO_CRM_LEADS } from '../data/presets';
import type {
  BatchReanimateRequest,
  CrmLeadRow,
  CrmSystem,
  SalesSegment,
} from '../types/reanimator';

interface BatchCrmViewProps {
  segment: SalesSegment;
  onSegmentChange: (segment: SalesSegment) => void;
  crm: CrmSystem;
  onCrmChange: (crm: CrmSystem) => void;
  companyAdvantage: string;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseCsvText(csv: string): CrmLeadRow[] {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const firstCells = splitCsvLine(lines[0], delimiter).map((c) => c.toLowerCase());
  const hasHeader =
    firstCells.some((c) => c.includes('имя') || c.includes('name') || c.includes('сделк')) ||
    firstCells.some((c) => c.includes('этап') || c.includes('stage'));

  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines.slice(0, 25).map((line, index) => {
    const cols = splitCsvLine(line, delimiter);
    const name = cols[0] || `Лид #${index + 1}`;
    const channel = cols[1] || 'Wazzup';
    const crmStage = cols[2] || 'Без ответа';
    const daysRaw = Number(cols[3]);
    const daysSilent = Number.isFinite(daysRaw) && daysRaw >= 0 ? daysRaw : 5;
    const lastMessage = cols[4] || cols[2] || 'Зависший диалог без ответа';

    return {
      id: `CSV-${index + 1}`,
      name,
      channel,
      crmStage,
      daysSilent,
      lastMessage,
    };
  });
}

export function BatchCrmView({
  segment,
  onSegmentChange,
  crm,
  onCrmChange,
  companyAdvantage,
}: BatchCrmViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [leads, setLeads] = useState<CrmLeadRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleFileUpload = async (file: File) => {
    setError(null);
    try {
      const text = await file.text();
      const parsed = parseCsvText(text);
      if (parsed.length === 0) {
        setError('Файл пустой или не содержит строк с лидами.');
        return;
      }
      setLeads(parsed);
    } catch {
      setError('Не удалось прочитать CSV-файл.');
    }
  };

  const handleLoadDemo = () => {
    setError(null);
    setLeads(DEMO_CRM_LEADS.map((l) => ({ ...l })));
  };

  const handleGenerateBatch = async () => {
    if (leads.length === 0 || isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      const payload: BatchReanimateRequest = {
        segment,
        crm,
        companyAdvantage: companyAdvantage.trim() || undefined,
        leads: leads.map(({ id, name, channel, crmStage, daysSilent, lastMessage }) => ({
          id,
          name,
          channel,
          crmStage,
          daysSilent,
          lastMessage,
        })),
      };

      const response = await fetch('/api/batch-reanimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        items?: Array<{ id: string; message: string }>;
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.items)) {
        throw new Error(data.error ?? 'Не удалось сгенерировать сообщения для базы.');
      }

      const map = new Map(data.items.map((item) => [item.id, item.message]));
      setLeads((prev) =>
        prev.map((row) => ({
          ...row,
          generatedReply: map.get(row.id) ?? row.generatedReply,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка пакетной генерации.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadCsv = () => {
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const header = ['ID', 'Имя / Компания', 'Канал', 'Этап CRM', 'Дней тишины', 'Контекст', 'Сообщение для возврата'];
    const rows = leads.map((l) =>
      [
        l.id,
        l.name,
        l.channel,
        l.crmStage,
        String(l.daysSilent),
        l.lastMessage,
        l.generatedReply ?? '',
      ]
        .map(escapeCell)
        .join(';')
    );
    const bom = '\uFEFF';
    const csvContent = bom + [header.map(escapeCell).join(';'), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reanimation_${crm}_ready.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const hasGenerated = leads.some((l) => Boolean(l.generatedReply));

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Пакетная реанимация базы amoCRM и Битрикс24
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
              Загрузите CSV-выгрузку забытых сделок (колонки: Имя; Канал; Этап; Дней тишины;
              Последний контекст) или протестируйте на демо-выгрузке из 4 лидов.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileUpload(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Загрузить CSV
            </button>

            <button
              type="button"
              onClick={handleLoadDemo}
              className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Демо-выгрузка CRM
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onCrmChange('amocrm')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  crm === 'amocrm' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                amoCRM
              </button>
              <button
                type="button"
                onClick={() => onCrmChange('bitrix24')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  crm === 'bitrix24' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Битрикс24
              </button>
            </div>

            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onSegmentChange('b2c')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  segment === 'b2c' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                B2C
              </button>
              <button
                type="button"
                onClick={() => onSegmentChange('b2b')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  segment === 'b2b' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                B2B
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasGenerated ? (
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать CSV для {crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM'}
              </button>
            ) : null}

            <button
              type="button"
              disabled={leads.length === 0 || isLoading}
              onClick={handleGenerateBatch}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Генерирую для {leads.length} лидов...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Сгенерировать сообщения ({leads.length})
                </>
              )}
            </button>
          </div>
        </div>

        {error ? (
          <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-900">
            {error}
          </div>
        ) : null}
      </div>

      {leads.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            База лидов пока не загружена
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Загрузите CSV-экспорт из amoCRM / Битрикс24 или нажмите «Демо-выгрузка CRM»,
            чтобы сгенерировать персональные сообщения сразу для всей пачки молчунов.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Лид</th>
                  <th className="py-3 px-4 whitespace-nowrap">Канал · Этап</th>
                  <th className="py-3 px-4 whitespace-nowrap">Тишина</th>
                  <th className="py-3 px-4">Контекст</th>
                  <th className="py-3 px-4 min-w-[320px]">Готовое сообщение (Wazzup / TG / MAX)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {leads.map((lead) => (
                  <tr key={lead.id} className="align-top">
                    <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {lead.name}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      <div>{lead.channel}</div>
                      <div className="text-slate-400 mt-0.5">{lead.crmStage}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {lead.daysSilent} дн.
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs leading-relaxed">
                      {lead.lastMessage}
                    </td>
                    <td className="py-3.5 px-4">
                      {lead.generatedReply ? (
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm text-slate-900 leading-relaxed">
                            {lead.generatedReply}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleCopy(lead.id, lead.generatedReply ?? '')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {copiedId === lead.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                Скопировано!
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Копировать
                              </>
                            )}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Нажмите «Сгенерировать сообщения»
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
