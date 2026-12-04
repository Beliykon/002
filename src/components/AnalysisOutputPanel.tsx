import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  BadgePercent,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Minimize2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Swords,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { detectStopPhrases } from '../data/presets';
import { postApi } from '../utils/api';
import type {
  AnalysisResult,
  BusinessProfile,
  CascadeRequest,
  CascadeResponse,
  ChanceLevel,
  ClientReconResult,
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
  businessProfile?: BusinessProfile;
  conversionLeader?: { scenarioId: ScenarioId; ratePct: number; rescuedCount: number } | null;
  clientRecon?: ClientReconResult | null;
  isReconLoading?: boolean;
  reconError?: string | null;
  onClearClientRecon?: () => void;
  onReanalyzeWithRecon?: () => void;
  onToggleRescued: () => void;
  onSelectWinningScenario: (winner: ScenarioId | 'custom') => void;
  onRetry: () => void;
  onInsertDemoChat: () => void;
  onRunDemoNow?: () => void;
  onSendToMarginDefender?: (chatText: string, extractedDealBudgetRub?: number) => void;
  onPracticeInSimulator?: (chatText: string) => void;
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
  businessProfile,
  conversionLeader,
  clientRecon,
  isReconLoading,
  reconError,
  onClearClientRecon,
  onReanalyzeWithRecon,
  onToggleRescued,
  onSelectWinningScenario,
  onRetry,
  onInsertDemoChat,
  onRunDemoNow,
  onSendToMarginDefender,
  onPracticeInSimulator,
  onUpdateScenarioMessage,
}: AnalysisOutputPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shorteningId, setShorteningId] = useState<ScenarioId | null>(null);
  const [planBTab, setPlanBTab] = useState<'objection' | 'channel' | 'cascade'>('objection');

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
    setPlanBTab('objection');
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
        businessProfile,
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
        businessProfile,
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

  const renderReconCard = () => {
    if (isReconLoading) {
      return (
        <div className="bg-white border border-blue-200 rounded-xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-800">
            <Loader2 className="w-4 h-4 animate-spin" />
            Проверяю сайт и открытые данные компании в реальном времени...
          </div>
          <div className="h-4 w-3/4 bg-slate-100 rounded animate-pulse" />
          <div className="h-14 w-full bg-slate-100 rounded-lg animate-pulse" />
        </div>
      );
    }

    if (!clientRecon) {
      if (reconError && !result) {
        return (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-900">
            {reconError}
          </div>
        );
      }
      return null;
    }

    const isCopiedRecon = copiedId === 'client_recon_icebreaker';
    return (
      <div className="bg-white border border-blue-200 rounded-xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Globe className="w-4 h-4 text-blue-700 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900">
              Досье клиента: {clientRecon.companyName}
            </h2>
            <span className="text-[11px] font-semibold text-blue-700">
              · {clientRecon.isLiveSearch ? 'Живые данные с сайта / поиска' : 'Профильный ИИ-разбор'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {result && onReanalyzeWithRecon ? (
              <button
                type="button"
                onClick={onReanalyzeWithRecon}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Вшить в 3 сценария
              </button>
            ) : null}
            {onClearClientRecon ? (
              <button
                type="button"
                onClick={onClearClientRecon}
                title="Закрыть досье"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
          {clientRecon.companySummary}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {clientRecon.offeringsAndFocus.length > 0 ? (
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg p-3 space-y-1.5">
              <div className="font-bold text-slate-800">Чем живут и на чём фокус</div>
              <ul className="space-y-1 text-slate-600 list-disc pl-4">
                {clientRecon.offeringsAndFocus.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {(clientRecon.painPointsOrGaps.length > 0 || clientRecon.personalizationHooks.length > 0) ? (
            <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-lg p-3 space-y-1.5">
              <div className="font-bold text-emerald-950">Точки роста и зацепки для диалога</div>
              <ul className="space-y-1 text-emerald-900 list-disc pl-4">
                {[...clientRecon.personalizationHooks, ...clientRecon.painPointsOrGaps]
                  .slice(0, 4)
                  .map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="bg-[#0F172A] text-white rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-400">
              Готовое касание с фактом о клиенте
            </span>
            <div className="flex items-center gap-1.5">
              <a
                href={`https://t.me/share/url?url=&text=${encodeURIComponent(clientRecon.readyIcebreaker)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-200 bg-slate-800 hover:bg-slate-700 rounded-md"
              >
                <ExternalLink className="w-3 h-3" />
                TG
              </a>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(clientRecon.readyIcebreaker)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-200 bg-slate-800 hover:bg-slate-700 rounded-md"
              >
                <ExternalLink className="w-3 h-3" />
                WA
              </a>
              <button
                type="button"
                onClick={() => handleCopy('client_recon_icebreaker', clientRecon.readyIcebreaker)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md cursor-pointer"
              >
                {isCopiedRecon ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {isCopiedRecon ? 'Скопировано' : 'Копировать'}
              </button>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
            {clientRecon.readyIcebreaker}
          </p>
        </div>

        {clientRecon.sources.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 pt-1">
            <span className="font-semibold text-slate-600">Источники:</span>
            {clientRecon.sources.map((src, idx) => (
              <a
                key={idx}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-700 hover:underline truncate max-w-[240px]"
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span className="truncate">{src.title}</span>
              </a>
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  if (!result) {
    if (isReconLoading || clientRecon || reconError) {
      return (
        <section aria-label="Разведка клиента" className="space-y-4">
          {renderReconCard()}
          {clientRecon ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Чтобы вшить эти факты во все 3 сценария ответа, вставьте переписку слева и нажмите{' '}
                <strong className="text-slate-900">«Вернуть клиента в диалог»</strong>.
              </span>
              <button
                type="button"
                onClick={onRunDemoNow ?? onInsertDemoChat}
                className="px-3.5 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap"
              >
                Проверить на примере чата →
              </button>
            </div>
          ) : null}
        </section>
      );
    }

    return (
      <section
        aria-label="Готовность к анализу"
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 flex flex-col justify-between min-h-[480px] shadow-2xs space-y-6"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">
              Посмотрите, как мёртвый чат оживает за 10 секунд
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Вставьте диалог слева (текстом, скриншотом или голосовым) — или запустите готовый
              разбор в один клик, чтобы сразу увидеть диагностику и 3 точечных ответа.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-red-700">
                Было · Слив сделки на 180 000 ₽
              </div>
              <p className="text-xs text-slate-600 leading-relaxed italic">
                «Добрый день! Напоминаю о себе, удалось ли ознакомиться с нашим КП? Подскажите,
                предложение ещё актуально?»
              </p>
              <div className="text-[11px] font-medium text-slate-400">
                Итог: прочитано, 6 дней тишины
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#0F172A] text-white border border-slate-800 space-y-2">
              <div className="text-xs font-bold text-emerald-400">
                Стало · Клиент ответил через 12 минут
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">
                «Сергей, без дожима: чтобы не грузить вас сметой целиком, сравнил 2 узких места
                по окупаемости за 1 квартал. Прислать расчёт в 3 цифры или пока отложим?»
              </p>
              <div className="text-[11px] font-medium text-emerald-300">
                Итог: созвон на следующий день
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-slate-400 tabular-nums">01</span>
              <span>Диагноз потери клиента + прогноз возврата</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-slate-400 tabular-nums">02</span>
              <span>3 сценария + каскад на День 1 / 4 / 10</span>
            </div>
          </div>
        </div>

        <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onInsertDemoChat}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Просто вставить текст
          </button>
          <button
            type="button"
            onClick={onRunDemoNow ?? onInsertDemoChat}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Показать магию на примере (1 клик)
            <ArrowRight className="w-4 h-4" />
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
      {renderReconCard()}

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

        {(result.diagnosis.managerMistakeQuote || result.diagnosis.extractedDealBudgetRub) ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {result.diagnosis.managerMistakeQuote ? (
              <div className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-950">
                <span className="font-semibold">Точка слива: </span>
                {result.diagnosis.managerMistakeQuote}
              </div>
            ) : null}
            {result.diagnosis.extractedDealBudgetRub ? (
              <div className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-900 font-semibold font-mono tabular-nums">
                Чек в чате ≈{' '}
                {new Intl.NumberFormat('ru-RU').format(result.diagnosis.extractedDealBudgetRub)} ₽
              </div>
            ) : null}
          </div>
        ) : null}

        {result.clientProfile ? (
          <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
              <div className="text-[11px] font-semibold text-slate-400 inline-flex items-center gap-1">
                <UserCheck className="w-3 h-3 text-blue-700" />
                Роль ЛПР
              </div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {result.clientProfile.lprRole}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
              <div className="text-[11px] font-semibold text-slate-400">Психотип</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {result.clientProfile.psychotype}
              </div>
            </div>
            <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
              <div className="text-[11px] font-semibold text-slate-400">Что сдвинет</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {result.clientProfile.decisionTrigger}
              </div>
            </div>
          </div>
        ) : null}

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
          const isLeader = conversionLeader && conversionLeader.scenarioId === scenario.id;
          const isAiRecommended = result.diagnosis.recommendedScenarioId === scenario.id;
          const highlighted = isLeader || isAiRecommended;
          return (
            <div
              key={scenario.id}
              className={`bg-white border rounded-xl p-5 shadow-2xs space-y-3 ${
                highlighted ? 'border-emerald-300 ring-1 ring-emerald-500/20' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    0{scenario.variantNumber}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{scenario.title}</h3>
                  <span className="text-xs text-slate-400">· {scenario.subtitle}</span>
                  {isLeader ? (
                    <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                      · Топ-конверсия ({conversionLeader.ratePct}% из спасённых)
                    </span>
                  ) : isAiRecommended ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700">
                      · <Sparkles className="w-3 h-3" />
                      Рекомендует ИИ
                      {result.diagnosis.recommendedReason
                        ? ` (${result.diagnosis.recommendedReason})`
                        : ''}
                    </span>
                  ) : null}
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

                  <a
                    href={`https://t.me/share/url?url=&text=${encodeURIComponent(scenario.message)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Открыть в Telegram"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    TG
                  </a>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(scenario.message)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Открыть в WhatsApp"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    WA
                  </a>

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

              {(() => {
                const msgLen = scenario.message.trim().length;
                const stopHits = detectStopPhrases(scenario.message);
                const discMatch = scenario.message.toLowerCase().match(/скидк\w*\s*(\d+)\s*%/);
                const overLimit =
                  businessProfile?.maxDiscountPercent !== undefined &&
                  discMatch?.[1] &&
                  Number(discMatch[1]) > businessProfile.maxDiscountPercent
                    ? Number(discMatch[1])
                    : null;

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-mono tabular-nums ${
                        msgLen > 200 ? 'text-amber-700 font-semibold' : 'text-slate-400'
                      }`}
                    >
                      {msgLen} симв. ·{' '}
                      {msgLen > 200
                        ? 'длинновато для экрана телефона — нажмите «Короче»'
                        : 'оптимально для мессенджера'}
                    </span>

                    {stopHits.length > 0 || overLimit !== null ? (
                      <span className="text-red-700 font-semibold">
                        {stopHits.length > 0
                          ? `Стоп-слово в тексте: ${stopHits[0].phrase}`
                          : `Скидка ${overLimit}% выше лимита компании (${businessProfile?.maxDiscountPercent}%)`}
                      </span>
                    ) : null}
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      {/* 3. Единый компактный блок «План Б»: Возражение / Смена канала / Каскад */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">
            План Б (если клиент возражает или молчит)
          </span>
          <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setPlanBTab('objection')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                planBTab === 'objection'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Возражение
            </button>
            <button
              type="button"
              onClick={() => setPlanBTab('channel')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                planBTab === 'channel'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Окно и другой канал
            </button>
            <button
              type="button"
              onClick={() => setPlanBTab('cascade')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                planBTab === 'cascade'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Каскад 1→4→10
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {planBTab === 'objection' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">
                  Ответ на возражение в 1 клик:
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

              {objectionError ? <p className="text-xs text-red-700 pt-1">{objectionError}</p> : null}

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
              ) : !isObjectionLoading ? (
                <p className="text-xs text-slate-500">
                  Нажмите на возражение выше, если клиент ответил «Дорого» или «Подумаю» — получите точный ответ без торга.
                </p>
              ) : null}
            </div>
          ) : null}

          {planBTab === 'channel' ? (
            <div className="space-y-4">
              {result.channelSwitchPlan ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                      <Clock className="w-3.5 h-3.5 text-blue-700" />
                      Если молчит 48ч → {result.channelSwitchPlan.altChannel}
                    </span>
                    <span className="text-slate-600 font-medium">
                      Окно: {result.channelSwitchPlan.bestTimeWindow}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <p className="text-xs sm:text-sm text-slate-800 flex-1 min-w-[220px] leading-relaxed">
                      {result.channelSwitchPlan.fallbackMessage}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy('channel_switch', result.channelSwitchPlan!.fallbackMessage)
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        copiedId === 'channel_switch'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {copiedId === 'channel_switch' ? (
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
                </div>
              ) : null}

              {result.followUpMessage ? (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-700">
                    Контрольное касание через 4 дня (если снова тишина):
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <p className="text-xs sm:text-sm text-slate-800 flex-1 min-w-[220px] leading-relaxed">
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
                </div>
              ) : null}
            </div>
          ) : null}

          {planBTab === 'cascade' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  Серия из 3 касаний (День 1 → 4 → 10) с защитой от спам-бана.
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
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="text-xs text-emerald-900 bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                    <span className="font-bold">Анти-спам: {cascadeResult.antiSpamStatus}. </span>
                    {cascadeResult.channelBridgeTip}
                  </div>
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
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* 4. Совет РОПа + бесшовные переходы */}
      <div className="bg-slate-100/80 border border-slate-200 rounded-xl px-5 py-3.5 space-y-3">
        <div className="flex flex-wrap items-baseline gap-2 text-sm">
          <span className="font-bold text-slate-900 shrink-0">Совет РОПа:</span>
          <span className="text-slate-700">{result.ropTip}</span>
        </div>

        {(onSendToMarginDefender || onPracticeInSimulator) ? (
          <div className="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center gap-2">
            {onSendToMarginDefender ? (
              <button
                type="button"
                onClick={() =>
                  onSendToMarginDefender(chatText, result.diagnosis.extractedDealBudgetRub)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <BadgePercent className="w-3.5 h-3.5 text-amber-600" />
                {result.diagnosis.extractedDealBudgetRub
                  ? `Защитить маржу (${new Intl.NumberFormat('ru-RU').format(result.diagnosis.extractedDealBudgetRub)} ₽) →`
                  : 'Защитить цену от скидки →'}
              </button>
            ) : null}
            {onPracticeInSimulator ? (
              <button
                type="button"
                onClick={() => onPracticeInSimulator(chatText)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5 text-emerald-400" />
                Отработать этого клиента в Тренажёре →
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </motion.section>
  );
}
