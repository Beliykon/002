import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BadgePercent,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  Loader2,
  Minimize2,
  ShieldCheck,
} from 'lucide-react';
import { countFilledBusinessBlocks } from '../data/businessPresets';
import { DEMO_BAD_DRAFTS, STOP_PHRASES } from '../data/presets';
import { postApi } from '../utils/api';
import type {
  BusinessProfile,
  CascadeRequest,
  CascadeResponse,
  DraftCheckRequest,
  DraftCheckResult,
  LearnedKnowledgeSummary,
  MarginDefendRequest,
  MarginDefendResponse,
  MessengerChannel,
  SalesSegment,
  ShortenRequest,
  ShortenResponse,
} from '../types/reanimator';

type AntiSlipMode = 'draft' | 'margin' | 'cascade';

interface AntiSlipViewProps {
  segment: SalesSegment;
  onSegmentChange: (segment: SalesSegment) => void;
  channel: MessengerChannel;
  onChannelChange: (channel: MessengerChannel) => void;
  companyAdvantage?: string;
  learnedContext?: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
  onOpenBusinessProfile?: () => void;
  initialMode?: AntiSlipMode;
  initialMarginObjection?: string;
  initialDealAmount?: number;
  onRecordSavedMargin?: (amountRub: number) => void;
}

export function AntiSlipView({
  segment,
  onSegmentChange,
  channel,
  onChannelChange,
  companyAdvantage,
  learnedContext,
  businessProfile,
  onOpenBusinessProfile,
  initialMode,
  initialMarginObjection,
  initialDealAmount,
  onRecordSavedMargin,
}: AntiSlipViewProps) {
  const [mode, setMode] = useState<AntiSlipMode>(initialMode ?? 'draft');

  // Draft check state
  const [draftText, setDraftText] = useState('');
  const [contextText, setContextText] = useState('');
  const [result, setResult] = useState<DraftCheckResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isShortening, setIsShortening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Margin Defender state
  const [dealAmount, setDealAmount] = useState(initialDealAmount || 300000);
  const [marginPercent, setMarginPercent] = useState(25);
  const [requestedDiscount, setRequestedDiscount] = useState(10);
  const [marginObjection, setMarginObjection] = useState(initialMarginObjection ?? '');
  const [marginResult, setMarginResult] = useState<MarginDefendResponse | null>(null);
  const [marginRecorded, setMarginRecorded] = useState(false);
  const [isMarginLoading, setIsMarginLoading] = useState(false);
  const [marginError, setMarginError] = useState<string | null>(null);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialMarginObjection) {
      setMarginObjection(initialMarginObjection);
      setMarginResult(null);
      setMarginRecorded(false);
    }
  }, [initialMarginObjection]);

  useEffect(() => {
    if (initialDealAmount && initialDealAmount > 0) {
      setDealAmount(initialDealAmount);
    }
  }, [initialDealAmount]);

  // Cascade 3-step state
  const [cascadeContext, setCascadeContext] = useState('');
  const [cascadeResult, setCascadeResult] = useState<CascadeResponse | null>(null);
  const [isCascadeLoading, setIsCascadeLoading] = useState(false);
  const [cascadeError, setCascadeError] = useState<string | null>(null);
  const [shorteningKey, setShorteningKey] = useState<string | null>(null);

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
        businessProfile,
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

  const handleMarginDefend = async () => {
    if (isMarginLoading) return;
    setIsMarginLoading(true);
    setMarginError(null);
    try {
      const data = await postApi<MarginDefendResponse>('/api/margin-defend', {
        dealAmount,
        marginPercent,
        requestedDiscountPercent: requestedDiscount,
        clientObjection:
          marginObjection.trim() ||
          `Клиент просит скидку ${requestedDiscount}%, ссылается на более дешёвое предложение конкурентов.`,
        segment,
        channel,
        companyAdvantage: companyAdvantage?.trim() || undefined,
        learnedContext,
        businessProfile,
      } satisfies MarginDefendRequest);
      setMarginResult(data);
    } catch (err) {
      setMarginError(err instanceof Error ? err.message : 'Не удалось рассчитать защиту маржи.');
    } finally {
      setIsMarginLoading(false);
    }
  };

  const handleShortenMarginOption = async (optionId: 'risks' | 'value_swap' | 'scope_trim', text: string) => {
    if (!text || shorteningKey) return;
    setShorteningKey(`margin_${optionId}`);
    try {
      const data = await postApi<ShortenResponse>('/api/shorten', {
        text,
        segment,
        channel,
      } satisfies ShortenRequest);
      if (data.shortened) {
        setMarginResult((prev) =>
          prev
            ? {
                ...prev,
                options: prev.options.map((opt) =>
                  opt.id === optionId ? { ...opt, message: data.shortened } : opt
                ),
              }
            : prev
        );
      }
    } catch {
      // Ignore shorten error
    } finally {
      setShorteningKey(null);
    }
  };

  const handleBuildCascade = async () => {
    if (cascadeContext.trim().length < 10 || isCascadeLoading) return;
    setIsCascadeLoading(true);
    setCascadeError(null);
    try {
      const data = await postApi<CascadeResponse>('/api/cascade', {
        chatOrContext: cascadeContext.trim(),
        segment,
        primaryChannel: channel,
        companyAdvantage: companyAdvantage?.trim() || undefined,
        learnedContext,
        businessProfile,
      } satisfies CascadeRequest);
      setCascadeResult(data);
    } catch (err) {
      setCascadeError(err instanceof Error ? err.message : 'Не удалось собрать каскад касаний.');
    } finally {
      setIsCascadeLoading(false);
    }
  };

  const handleShortenCascadeStep = async (stepIndex: number, text: string) => {
    if (!text || shorteningKey) return;
    setShorteningKey(`cascade_${stepIndex}`);
    try {
      const data = await postApi<ShortenResponse>('/api/shorten', {
        text,
        segment,
        channel,
      } satisfies ShortenRequest);
      if (data.shortened) {
        setCascadeResult((prev) =>
          prev
            ? {
                ...prev,
                steps: prev.steps.map((step, idx) =>
                  idx === stepIndex ? { ...step, message: data.shortened } : step
                ),
              }
            : prev
        );
      }
    } catch {
      // Ignore shorten error
    } finally {
      setShorteningKey(null);
    }
  };

  // Live financial calculations for Margin Defender
  const liveLossRub = Math.round((Math.max(1000, dealAmount) * Math.max(1, requestedDiscount)) / 100);
  const liveProfitRub = Math.round((Math.max(1000, dealAmount) * Math.max(5, marginPercent)) / 100);
  const liveBurnPct = Math.min(100, Math.round((liveLossRub / Math.max(1, liveProfitRub)) * 100));
  const liveRemaining = Math.max(1, liveProfitRub - liveLossRub);
  const liveExtraDeals = Math.max(1, Math.round((liveLossRub / liveRemaining) * 10) / 10);

  const riskVisual =
    result?.riskLevel === 'Высокий'
      ? { color: 'text-red-700', Icon: AlertTriangle }
      : result?.riskLevel === 'Средний'
        ? { color: 'text-amber-700', Icon: AlertTriangle }
        : { color: 'text-emerald-700', Icon: CheckCircle2 };

  return (
    <div className="space-y-6">
      {/* Переключатель 3 инструментов Анти-слива */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 shadow-2xs grid grid-cols-1 sm:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setMode('draft')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            mode === 'draft'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Проверка черновика и стоп-слова
        </button>

        <button
          type="button"
          onClick={() => setMode('margin')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            mode === 'margin'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BadgePercent className="w-4 h-4" />
          Защитник маржи (анти-скидка)
        </button>

        <button
          type="button"
          onClick={() => setMode('cascade')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            mode === 'cascade'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-4 h-4" />
          Каскад 3 касаний (анти-бан)
        </button>
      </div>

      {mode === 'draft' ? (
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
      ) : null}

      {mode === 'margin' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-2xs p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="text-lg font-bold text-slate-900">
                  Защитник маржи (анти-скидка)
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Показывает цену скидки в чистой прибыли и даёт 3 ответа без падения в цене
                </p>
              </div>
              {onOpenBusinessProfile ? (
                <button
                  type="button"
                  onClick={onOpenBusinessProfile}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Briefcase className="w-3.5 h-3.5 text-blue-700" />
                  Паспорт и бартер (
                  {businessProfile ? countFilledBusinessBlocks(businessProfile) : 0}/5)
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Сумма сделки, ₽
                </label>
                <input
                  type="number"
                  min={1000}
                  step={5000}
                  value={dealAmount}
                  onChange={(e) => setDealAmount(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ваша маржа, %
                </label>
                <input
                  type="number"
                  min={5}
                  max={95}
                  value={marginPercent}
                  onChange={(e) => setMarginPercent(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Просит скидку, %
                </label>
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={requestedDiscount}
                  onChange={(e) => setRequestedDiscount(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-2 text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>
            </div>

            <div
              className={`p-3.5 rounded-xl border text-xs leading-relaxed space-y-1 ${
                liveBurnPct >= 40
                  ? 'bg-red-50 border-red-200 text-red-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div className="font-bold">
                Скидка {requestedDiscount}% (−{liveLossRub.toLocaleString('ru-RU')} ₽) сжигает{' '}
                {liveBurnPct}% вашей чистой прибыли по сделке!
              </div>
              <div>
                Прибыль падает с {liveProfitRub.toLocaleString('ru-RU')} ₽ до{' '}
                {Math.max(0, liveProfitRub - liveLossRub).toLocaleString('ru-RU')} ₽. Чтобы вернуть
                потерю, отделу нужно продать в +{liveExtraDeals} раза больше.
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Что написал клиент про цену
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setMarginObjection(
                      'Сергей: «У конкурентов смета на 10% ниже, если подвинетесь в цене — готовы подписать на этой неделе»'
                    )
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Вставить пример
                </button>
              </div>
              <textarea
                value={marginObjection}
                onChange={(e) => setMarginObjection(e.target.value)}
                rows={4}
                placeholder="Например: «Дорого, конкуренты предлагают на 10% дешевле» или «Дадите скидку 15% — оплатим сегодня»..."
                className="w-full p-3 text-sm bg-slate-50/60 border border-slate-200 rounded-xl resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
              />
            </div>

            <button
              type="button"
              disabled={isMarginLoading}
              onClick={handleMarginDefend}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              {isMarginLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Подбираю обмен без потери маржи...
                </>
              ) : (
                <>
                  <BadgePercent className="w-4 h-4" />
                  Защитить маржу — дать 3 ответа без скидки
                </>
              )}
            </button>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-2xs p-6 min-h-[380px] space-y-5">
            {marginError ? (
              <div className="p-4 rounded-lg border border-red-200 bg-red-50 text-sm text-red-900">
                {marginError}
              </div>
            ) : !marginResult ? (
              <div className="space-y-3 max-w-lg">
                <h2 className="text-base font-bold text-slate-900">
                  Как не отдавать чистую прибыль при фразе «Дорого»
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Вместо прямой скидки деньгами ИИ предложит 3 рабочих хода: вскрыть скрытую
                  экономию конкурента, обменять цену на удобную рассрочку/сервис или урезать
                  комплектацию ровно под бюджет клиента с сохранением вашей рентабельности.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm font-medium text-slate-900 flex-1 min-w-[220px]">
                    <span className="font-bold text-blue-700">Совет РОПа: </span>
                    {marginResult.ropSummary}
                  </div>
                  {onRecordSavedMargin ? (
                    <button
                      type="button"
                      disabled={marginRecorded}
                      onClick={() => {
                        onRecordSavedMargin(marginResult.discountLossRub);
                        setMarginRecorded(true);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        marginRecorded
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {marginRecorded
                        ? `Зачтено +${marginResult.discountLossRub.toLocaleString('ru-RU')} ₽`
                        : `Удержали скидку (+${marginResult.discountLossRub.toLocaleString('ru-RU')} ₽ в табло)`}
                    </button>
                  ) : null}
                </div>

                {marginResult.options.map((opt) => (
                  <div
                    key={opt.id}
                    className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{opt.title}</div>
                        <div className="text-xs text-slate-500">{opt.subtitle}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={shorteningKey === `margin_${opt.id}`}
                          onClick={() => void handleShortenMarginOption(opt.id, opt.message)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                        >
                          {shorteningKey === `margin_${opt.id}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Minimize2 className="w-3.5 h-3.5" />
                          )}
                          Короче
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`m_${opt.id}`, opt.message)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                            copiedId === `m_${opt.id}`
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          {copiedId === `m_${opt.id}` ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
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
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed bg-slate-50/70 p-3 rounded-lg">
                      {opt.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {mode === 'cascade' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-2xs p-5 sm:p-6 space-y-5">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Каскад 3 касаний (День 1 → 4 → 10)
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Серия мягких сообщений без спам-триггеров и с переводом диалога в Telegram / MAX
              </p>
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
                <label className="text-xs font-semibold text-slate-700">
                  Переписка или описание зависшего лида
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCascadeContext(
                      'Клиент Алексей с Авито, 4 дня назад запросил расчёт ангара 600 м2, получил КП в WhatsApp и перестал отвечать.'
                    )
                  }
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  Вставить пример
                </button>
              </div>
              <textarea
                value={cascadeContext}
                onChange={(e) => setCascadeContext(e.target.value)}
                rows={5}
                placeholder="Вставьте диалог или кратко опишите: откуда лид, что отправляли и сколько дней молчит..."
                className="w-full p-3.5 text-sm leading-relaxed bg-slate-50/60 border border-slate-200 rounded-xl resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white"
              />
            </div>

            <button
              type="button"
              disabled={cascadeContext.trim().length < 10 || isCascadeLoading}
              onClick={handleBuildCascade}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-xl transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isCascadeLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Собираю безопасную серию...
                </>
              ) : (
                <>
                  <Layers className="w-4 h-4" />
                  Собрать серию 1 → 4 → 10 день
                </>
              )}
            </button>
          </section>

          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-2xs p-6 min-h-[380px] space-y-5">
            {cascadeError ? (
              <div className="p-4 rounded-lg border border-red-200 bg-red-50 text-sm text-red-900">
                {cascadeError}
              </div>
            ) : !cascadeResult ? (
              <div className="space-y-3 max-w-lg">
                <h2 className="text-base font-bold text-slate-900">
                  Возврат в 3 касания без блокировки номеров
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Первое сообщение часто тонет в чатах. Каскад готовит 3 разных захода с
                  интервалами (польза на 1-й день → короткий мост в Telegram/MAX или голосовое на
                  4-й день → экологичное закрытие по Воссу на 10-й день), проверенных от
                  спам-фильтров.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-1.5">
                  <div className="text-xs font-bold text-emerald-900">
                    Анти-спам статус: {cascadeResult.antiSpamStatus}
                  </div>
                  <ul className="text-xs text-emerald-950 list-disc pl-4 space-y-0.5">
                    {cascadeResult.antiSpamNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                  <div className="text-xs text-slate-700 pt-1">
                    <span className="font-semibold">Смена канала: </span>
                    {cascadeResult.channelBridgeTip}
                  </div>
                </div>

                {cascadeResult.steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-blue-700 uppercase">
                            {step.dayLabel}
                          </span>
                          <span className="text-xs font-semibold text-slate-500">
                            · {step.channelLabel}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">{step.goal}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={shorteningKey === `cascade_${idx}`}
                          onClick={() => void handleShortenCascadeStep(idx, step.message)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                        >
                          {shorteningKey === `cascade_${idx}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Minimize2 className="w-3.5 h-3.5" />
                          )}
                          Короче
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`casc_${idx}`, step.message)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                            copiedId === `casc_${idx}`
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          {copiedId === `casc_${idx}` ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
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
                    </div>
                    <p className="text-sm text-slate-900 leading-relaxed bg-slate-50 p-3 rounded-lg">
                      {step.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
