import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Minimize2,
  ShieldCheck,
} from 'lucide-react';
import { DEMO_BAD_DRAFTS, STOP_PHRASES } from '../data/presets';
import { postApi } from '../utils/api';
import type {
  DraftCheckRequest,
  DraftCheckResult,
  LearnedKnowledgeSummary,
  MessengerChannel,
  SalesSegment,
  ShortenRequest,
  ShortenResponse,
} from '../types/reanimator';

interface AntiSlipViewProps {
  segment: SalesSegment;
  onSegmentChange: (segment: SalesSegment) => void;
  channel: MessengerChannel;
  onChannelChange: (channel: MessengerChannel) => void;
  learnedContext?: LearnedKnowledgeSummary;
}

export function AntiSlipView({
  segment,
  onSegmentChange,
  channel,
  onChannelChange,
  learnedContext,
}: AntiSlipViewProps) {
  const [draftText, setDraftText] = useState('');
  const [contextText, setContextText] = useState('');
  const [result, setResult] = useState<DraftCheckResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isShortening, setIsShortening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const handleCheck = async () => {
    if (draftText.trim().length < 5 || isLoading) return;
    setIsLoading(true);
    setError(null);
    try {
      const data = await postApi<DraftCheckResult>('/api/check-draft', {
        draftText: draftText.trim(),
        segment,
        channel,
        contextText: contextText.trim() || undefined,
        learnedContext,
      } satisfies DraftCheckRequest);
      if (!data.riskLevel) {
        throw new Error('Не удалось проверить черновик.');
      }
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка проверки черновика.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleShortenRewritten = async () => {
    if (!result?.rewrittenMessage || isShortening) return;
    setIsShortening(true);
    try {
      const data = await postApi<ShortenResponse>('/api/shorten', {
        text: result.rewrittenMessage,
        segment,
        channel,
      } satisfies ShortenRequest);
      if (data.shortened) {
        setResult((prev) => (prev ? { ...prev, rewrittenMessage: data.shortened } : prev));
      }
    } catch {
      // Keep existing message on error
    } finally {
      setIsShortening(false);
    }
  };

  const riskVisual =
    result?.riskLevel === 'Высокий'
      ? { color: 'text-red-700', Icon: AlertTriangle }
      : result?.riskLevel === 'Средний'
        ? { color: 'text-amber-700', Icon: AlertTriangle }
        : { color: 'text-emerald-700', Icon: CheckCircle2 };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-2xs p-5 sm:p-6 space-y-5">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Анти-слив проверка до отправки
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Проверьте черновик менеджера перед отправкой в Wazzup, Telegram или MAX
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-full">
            <button
              type="button"
              onClick={() => onSegmentChange('b2c')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                segment === 'b2c' ? 'bg-blue-700 text-white' : 'text-slate-600'
              }`}
            >
              B2C
            </button>
            <button
              type="button"
              onClick={() => onSegmentChange('b2b')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap cursor-pointer ${
                segment === 'b2b' ? 'bg-blue-700 text-white' : 'text-slate-600'
              }`}
            >
              B2B (от 100к)
            </button>
          </div>

          <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'wazzup', label: 'Wazzup' },
                { id: 'telegram', label: 'Telegram' },
                { id: 'max', label: 'MAX' },
              ] as const
            ).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => onChannelChange(ch.id)}
                className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  channel === ch.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="draft-textarea" className="text-xs font-semibold text-slate-700">
                Черновик сообщения
              </label>
              <button
                type="button"
                onClick={() => setDraftText(DEMO_BAD_DRAFTS[segment])}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Вставить плохой черновик
              </button>
            </div>
            <textarea
              id="draft-textarea"
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={5}
              placeholder="Напишите или вставьте сообщение, которое менеджер хочет отправить клиенту..."
              className="w-full p-3.5 text-sm leading-relaxed bg-slate-50/60 border border-slate-200 rounded-xl resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="draft-context" className="block text-xs font-semibold text-slate-700 mb-1.5">
              О чем был прошлый шаг (необязательно)
            </label>
            <input
              id="draft-context"
              type="text"
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              placeholder="Например: вчера скинули прайс, клиент молчит"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
            />
          </div>

          <button
            type="button"
            disabled={draftText.trim().length < 5 || isLoading}
            onClick={handleCheck}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Проверяю черновик...
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                Проверить на риск слива
              </>
            )}
          </button>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-2xs p-6 min-h-[380px] flex flex-col justify-between">
          {error ? (
            <div className="p-4 rounded-lg border border-red-200 bg-red-50 text-sm text-red-900">
              {error}
            </div>
          ) : !result ? (
            <div className="space-y-4 max-w-lg">
              <h2 className="text-base font-bold text-slate-900">
                Фильтр РОПа перед нажатием «Отправить»
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Проверяет сообщение до того, как оно уйдет в Wazzup, Telegram или MAX:
                находит фразы-паразиты, давление, канцеляризмы и сразу переписывает в
                живой формат с легким вопросом на 5 секунд.
              </p>
              <button
                type="button"
                onClick={() => setDraftText(DEMO_BAD_DRAFTS[segment])}
                className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                Загрузить пример с ошибками
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className={`inline-flex items-center gap-2 text-sm font-bold ${riskVisual.color}`}>
                  <riskVisual.Icon className="w-4 h-4" />
                  Риск игнора: {result.riskLevel}
                </div>
              </div>

              <p className="text-sm font-medium text-slate-900 leading-relaxed">
                {result.verdict}
              </p>

              {result.issues.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500">
                    Что вызовет отторжение:
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                    {result.issues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-bold text-slate-900">
                    Безопасная версия для отправки
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isShortening}
                      onClick={() => void handleShortenRewritten()}
                      title="Сократить до 1–2 строк"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isShortening ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Minimize2 className="w-3.5 h-3.5" />
                      )}
                      Короче
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy('rewritten', result.rewrittenMessage)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        copiedId === 'rewritten'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {copiedId === 'rewritten' ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Скопировано!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Скопировать в 1 клик
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-900 leading-relaxed">
                  {result.rewrittenMessage}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Справочник стоп-слов */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          Стоп-слова 2027 и честные замены
        </h2>
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-5 w-1/4">Стоп-фраза</th>
                  <th className="py-3 px-5 w-1/3">Почему не работает</th>
                  <th className="py-3 px-5">Рабочая альтернатива</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {STOP_PHRASES.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="py-3.5 px-5 font-semibold text-red-800">{item.phrase}</td>
                    <td className="py-3.5 px-5 text-slate-700 leading-relaxed">
                      {item.whyItFails}
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-slate-900 leading-relaxed">
                          {item.healthyAlternative}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.id, item.healthyAlternative)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {copiedId === item.id ? (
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
