import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  Loader2,
  Minimize2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { postApi } from '../utils/api';
import type {
  AnalysisResult,
  CascadeRequest,
  CascadeResponse,
  ChanceLevel,
  LearnedKnowledgeSummary,
  MessengerChannel,
  ObjectionReplyRequest,
  ObjectionType,
  SalesSegment,
  ScenarioId,
  ShortenRequest,
  ShortenResponse,
} from '../types/reanimator';

interface AnalysisOutputPanelProps {
  result: AnalysisResult | null;
  isLoading: boolean;
  error: string | null;
  isRescued: boolean;
  winningScenario: ScenarioId | 'custom' | null;
  averageCheck: number;
  chatText: string;
  segment: SalesSegment;
  channel: MessengerChannel;
  companyAdvantage: string;
  learnedContext?: LearnedKnowledgeSummary;
  onToggleRescued: () => void;
  onSelectWinningScenario: (winner: ScenarioId | 'custom') => void;
  onRetry: () => void;
  onInsertDemoChat: () => void;
  onUpdateScenarioMessage: (scenarioId: ScenarioId, message: string) => void;
}

const OBJECTION_BUTTONS: Array<{ id: ObjectionType; label: string }> = [
  { id: 'expensive', label: '«Дорого»' },
  { id: 'think', label: '«Подумаю»' },
  { id: 'not_relevant', label: '«Не актуально»' },
  { id: 'competitor', label: '«Есть подрядчик»' },
];

const WINNER_OPTIONS: Array<{ id: ScenarioId | 'custom'; label: string }> = [
  { id: 'expert_value', label: 'Вар. 1' },
  { id: 'tension_release', label: 'Вар. 2' },
  { id: 'eco_close', label: 'Вар. 3' },
  { id: 'custom', label: 'Свой' },
];

function getChanceVisual(level: ChanceLevel) {
  switch (level) {
    case 'Высокий':
      return { textClass: 'text-emerald-700', Icon: CheckCircle2 };
    case 'Средний':
      return { textClass: 'text-amber-700', Icon: TrendingUp };
    case 'Низкий':
      return { textClass: 'text-red-700', Icon: ShieldAlert };
  }
}

export function AnalysisOutputPanel({
  result,
  isLoading,
  error,
  isRescued,
  winningScenario,
  averageCheck,
  chatText,
  segment,
  channel,
  companyAdvantage,
  learnedContext,
  onToggleRescued,
  onSelectWinningScenario,
  onRetry,
  onInsertDemoChat,
  onUpdateScenarioMessage,
}: AnalysisOutputPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shorteningId, setShorteningId] = useState<ScenarioId | null>(null);
  const [showFollowUp, setShowFollowUp] = useState(false);

  const [activeObjection, setActiveObjection] = useState<ObjectionType | null>(null);
  const [objectionReply, setObjectionReply] = useState<{
    reply: string;
    rationale: string;
  } | null>(null);
  const [isObjectionLoading, setIsObjectionLoading] = useState(false);
  const [objectionError, setObjectionError] = useState<string | null>(null);
  const [cascadeResult, setCascadeResult] = useState<CascadeResponse | null>(null);
  const [isCascadeLoading, setIsCascadeLoading] = useState(false);
  const [cascadeError, setCascadeError] = useState<string | null>(null);

  useEffect(() => {
    setShowFollowUp(false);
    setActiveObjection(null);
    setObjectionReply(null);
    setObjectionError(null);
    setShorteningId(null);
    setCascadeResult(null);
    setCascadeError(null);
  }, [result]);

  const handleBuildInlineCascade = async () => {
    if (isCascadeLoading || chatText.trim().length < 10) return;
    setIsCascadeLoading(true);
    setCascadeError(null);
    try {
      const data = await postApi<CascadeResponse>('/api/cascade', {
        chatOrContext: chatText.trim(),
        segment,
        primaryChannel: channel,
        companyAdvantage: companyAdvantage.trim() || undefined,
        learnedContext,
      } satisfies CascadeRequest);
      setCascadeResult(data);
    } catch (err) {
      setCascadeError(err instanceof Error ? err.message : 'Не удалось собрать серию касаний.');
    } finally {
      setIsCascadeLoading(false);
    }
  };

  const handleShortenScenario = async (scenarioId: ScenarioId, message: string) => {
    if (shorteningId || message.trim().length < 15) return;
    setShorteningId(scenarioId);
    try {
      const data = await postApi<ShortenResponse>('/api/shorten', {
        text: message,
        segment,
        channel,
      } satisfies ShortenRequest);
      if (data.shortened) {
        onUpdateScenarioMessage(scenarioId, data.shortened);
      }
    } catch {
      // Ignore shorten errors and keep existing message
    } finally {
      setShorteningId(null);
    }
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

  const handleObjectionClick = async (objection: ObjectionType) => {
    setActiveObjection(objection);
    setIsObjectionLoading(true);
    setObjectionError(null);
    try {
      const data = await postApi<{ reply?: string; rationale?: string }>('/api/objection', {
        chatText,
        segment,
        channel,
        objection,
        companyAdvantage: companyAdvantage.trim() || undefined,
        learnedContext,
      } satisfies ObjectionReplyRequest);
      if (!data.reply) {
        throw new Error('Не удалось подобрать ответ на возражение.');
      }
      setObjectionReply({ reply: data.reply, rationale: data.rationale ?? '' });
    } catch (err) {
      setObjectionError(err instanceof Error ? err.message : 'Ошибка при генерации ответа.');
    } finally {
      setIsObjectionLoading(false);
    }
  };

  if (isLoading) {
    return (
      <section aria-label="Загрузка анализа" className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="h-4 w-36 bg-slate-200 rounded animate-pulse" />
          <div className="h-5 w-full bg-slate-100 rounded animate-pulse" />
        </div>
        {[1, 2, 3].map((item) => (
          <div
            key={item}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
          >
            <div className="flex justify-between">
              <div className="h-4 w-56 bg-slate-200 rounded animate-pulse" />
              <div className="h-7 w-32 bg-slate-100 rounded-lg animate-pulse" />
            </div>
            <div className="h-16 w-full bg-slate-100 rounded-lg animate-pulse" />
          </div>
        ))}
      </section>
    );
  }

  if (error) {
    return (
      <section
        aria-label="Ошибка анализа"
        className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-center min-h-[380px]"
      >
        <div className="max-w-md w-full p-5 rounded-xl border border-red-200 bg-red-50/70 space-y-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-red-950">Ошибка при анализе</h2>
              <p className="text-sm text-red-900 leading-relaxed">{error}</p>
            </div>
          </div>
          <div className="pl-8">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Повторить
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section
        aria-label="Готовность к анализу"
        className="bg-white border border-slate-200 rounded-xl p-7 sm:p-8 flex flex-col justify-between min-h-[480px] shadow-2xs"
      >
        <div className="space-y-5 max-w-lg">
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Диагноз слива и 3 живых ответа появятся здесь
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Вставьте диалог из Wazzup, Telegram или MAX — текстом, скриншотом (`Ctrl+V`)
              или голосовым файлом. Система учтет специфику вашей CRM (amoCRM / Битрикс24)
              и подготовит 3 точечных сообщения без стоп-слов.
            </p>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-3 text-sm text-slate-700">
            <div className="flex items-baseline gap-3">
              <span className="text-xs font-mono text-slate-400 tabular-nums">01</span>
              <span>Диагноз слива и прогноз шанса на возврат</span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="text-xs font-mono text-slate-400 tabular-nums">02</span>
              <span>3 сценария возврата с A/B-трекингом сработавшего варианта</span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="text-xs font-mono text-slate-400 tabular-nums">03</span>
              <span>Второе касание через 4 дня + отработка возражений в 1 клик</span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="text-xs font-mono text-slate-400 tabular-nums">04</span>
              <span>Совет РОПа для менеджера на будущее</span>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">Проверить работу прямо сейчас:</span>
          <button
            type="button"
            onClick={onInsertDemoChat}
            className="px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Вставить демо-чат
          </button>
        </div>
      </section>
    );
  }

  const { textClass: chanceTextClass, Icon: ChanceIcon } = getChanceVisual(
    result.diagnosis.chanceLevel
  );
  const formattedCheck = new Intl.NumberFormat('ru-RU').format(averageCheck);

  return (
    <motion.section
      aria-label="Результат диагностики"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      {/* 1. Карточка «Диагноз слива» + A/B фиксация */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-slate-900">Диагноз слива</h2>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold ${chanceTextClass}`}
            >
              <ChanceIcon className="w-3.5 h-3.5 shrink-0" />
              Шанс: {result.diagnosis.chanceLevel}
            </span>
            <span className="hidden sm:inline text-xs text-slate-500">
              ({result.diagnosis.chanceNote})
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleRescued}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isRescued
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            {isRescued
              ? `Сделка спасена (+${formattedCheck} ₽)`
              : `Клиент ответил (+${formattedCheck} ₽)`}
          </button>
        </div>

        <p className="text-sm text-slate-800 leading-relaxed font-medium">
          {result.diagnosis.verdict}
        </p>

        {isRescued ? (
          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600">
              Какой вариант вернул клиента (для A/B-аналитики):
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {WINNER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectWinningScenario(opt.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    winningScenario === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* 2. 3 карточки с готовыми ответами */}
      <div className="space-y-3">
        {result.scenarios.map((scenario) => {
          const isCopied = copiedId === scenario.id;
          return (
            <div
              key={scenario.id}
              className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    0{scenario.variantNumber}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{scenario.title}</h3>
                  <span className="text-xs text-slate-400">· {scenario.subtitle}</span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={shorteningId === scenario.id}
                    onClick={() => void handleShortenScenario(scenario.id, scenario.message)}
                    title="Сжать до 1–2 коротких строк для мессенджера"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {shorteningId === scenario.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Minimize2 className="w-3.5 h-3.5" />
                    )}
                    Короче
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(scenario.id, scenario.message)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      isCopied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {isCopied ? (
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

              <textarea
                aria-label={`${scenario.title}: текст сообщения`}
                value={scenario.message}
                onChange={(e) => onUpdateScenarioMessage(scenario.id, e.target.value)}
                rows={2}
                className="w-full p-3 text-sm leading-relaxed text-slate-900 bg-slate-50/70 border border-slate-200 rounded-lg resize-y focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white transition-colors"
              />
            </div>
          );
        })}
      </div>

      {/* 3. Второе касание через 4 дня */}
      {result.followUpMessage ? (
        <div className="bg-white border border-slate-200 rounded-xl shadow-2xs">
          <button
            type="button"
            onClick={() => setShowFollowUp((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <span>Если снова промолчал — второе касание через 4 дня</span>
            {showFollowUp ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showFollowUp ? (
            <div className="px-5 pb-4 pt-1 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-800 flex-1 min-w-[220px] leading-relaxed">
                {result.followUpMessage}
              </p>
              <button
                type="button"
                onClick={() => handleCopy('followup', result.followUpMessage)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  copiedId === 'followup'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {copiedId === 'followup' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Скопировано!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Скопировать
                  </>
                )}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 4. Реакция на возражение в 1 клик */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-900">
            Если клиент ответил возражением:
          </span>
          <div className="flex flex-wrap gap-1.5">
            {OBJECTION_BUTTONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={isObjectionLoading}
                onClick={() => void handleObjectionClick(btn.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                  activeObjection === btn.id
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {isObjectionLoading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Подбираю спокойный ответ без давления...
          </div>
        ) : null}

        {objectionError ? (
          <p className="text-xs text-red-700 pt-1">{objectionError}</p>
        ) : null}

        {!isObjectionLoading && objectionReply ? (
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="text-sm text-slate-900 leading-relaxed flex-1 min-w-[220px]">
                {objectionReply.reply}
              </p>
              <button
                type="button"
                onClick={() => handleCopy('objection-reply', objectionReply.reply)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  copiedId === 'objection-reply'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {copiedId === 'objection-reply' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Скопировано!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Скопировать
                  </>
                )}
              </button>
            </div>
            {objectionReply.rationale ? (
              <p className="text-xs text-slate-500">{objectionReply.rationale}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* 5. Каскад 3 касаний (День 1 -> 4 -> 10) + защита от бана */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-slate-900">
              Если клиент снова не ответит — 3-шаговый каскад без блокировок
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              День 1 (польза) → День 4 (мост в Telegram/MAX или голосовое) → День 10 (закрытие по Воссу)
            </div>
          </div>
          <button
            type="button"
            disabled={isCascadeLoading}
            onClick={() => void handleBuildInlineCascade()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {isCascadeLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Собираю серию...
              </>
            ) : (
              <>
                <Layers className="w-3.5 h-3.5" />
                {cascadeResult ? 'Обновить каскад' : 'Собрать каскад 1 → 4 → 10 день'}
              </>
            )}
          </button>
        </div>

        {cascadeError ? <p className="text-xs text-red-700">{cascadeError}</p> : null}

        {cascadeResult ? (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="text-xs text-emerald-900 bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
              <span className="font-bold">Анти-спам: {cascadeResult.antiSpamStatus}. </span>
              {cascadeResult.channelBridgeTip}
            </div>
            <div className="space-y-2.5">
              {cascadeResult.steps.map((step, idx) => (
                <div
                  key={idx}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="flex-1 min-w-[220px] space-y-1">
                    <div className="text-[11px] font-bold text-blue-700">
                      {step.dayLabel} · {step.channelLabel}
                    </div>
                    <p className="text-sm text-slate-900 leading-relaxed">{step.message}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(`inline_casc_${idx}`, step.message)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md shrink-0 cursor-pointer ${
                      copiedId === `inline_casc_${idx}`
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 text-white hover:bg-slate-800'
                    }`}
                  >
                    {copiedId === `inline_casc_${idx}` ? (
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
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* 6. Совет РОПа */}
      <div className="bg-slate-100/80 border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-baseline gap-2 text-sm">
        <span className="font-bold text-slate-900 shrink-0">Совет РОПа:</span>
        <span className="text-slate-700">{result.ropTip}</span>
      </div>
    </motion.section>
  );
}
