import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { countFilledBusinessBlocks } from '../data/businessPresets';
import { SIMULATOR_SCENARIOS } from '../data/simulatorPlaybooks';
import { postApi, streamSimulatorTurn } from '../utils/api';
import { getScenarioAvatar } from '../utils/clientAvatars';
import { DealPulseEcg } from './DealPulseEcg';
import type {
  BusinessProfile,
  CrmSystem,
  LearnedKnowledgeSummary,
  LearnedMaterialItem,
  LearnedMaterialKind,
  LearnMaterialRequest,
  LearnMaterialResponse,
  MessengerChannel,
  SalesSegment,
  SimulatorMessage,
  SimulatorScenarioConfig,
  SimulatorTurnRequest,
} from '../types/reanimator';

interface SimulatorViewProps {
  segment: SalesSegment;
  channel: MessengerChannel;
  crm: CrmSystem;
  learnedItems: LearnedMaterialItem[];
  learnedContext: LearnedKnowledgeSummary;
  businessProfile?: BusinessProfile;
  onOpenBusinessProfile?: () => void;
  onAddLearnedItem: (item: LearnedMaterialItem) => void;
  onRemoveLearnedItem: (id: string) => void;
  onClearLearnedItems: () => void;
  focusScenarioId?: string | null;
}

interface TurnCheckpoint {
  messages: SimulatorMessage[];
  status: 'active' | 'warm' | 'ghosted';
  ropFeedback: string;
  score: number;
  streak: number;
  clientThought: string | null;
  tacticUsed: string | null;
  matchedKnowledge: string[];
}

function getNegotiatorRank(score: number): string {
  if (score >= 85) return 'РОП-хирург';
  if (score >= 70) return 'Мастер СПИН';
  if (score >= 50) return 'Переговорщик';
  return 'Стажёр дожима';
}

function getPatienceMeta(score: number, status: 'active' | 'warm' | 'ghosted') {
  if (status === 'ghosted' || score < 35) {
    return { label: 'На грани игнора', barClass: 'bg-red-500', textClass: 'text-red-700' };
  }
  if (status === 'warm' || score >= 80) {
    return { label: 'Готов к шагу', barClass: 'bg-emerald-500', textClass: 'text-emerald-700' };
  }
  if (score >= 65) {
    return { label: 'Живой интерес', barClass: 'bg-blue-600', textClass: 'text-blue-700' };
  }
  return { label: 'Скепсис', barClass: 'bg-amber-500', textClass: 'text-amber-700' };
}

function playFeedbackTone(kind: 'reply' | 'win' | 'ghost') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    if (kind === 'win') {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'ghost') {
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.setValueAtTime(165, now + 0.1);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else {
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  } catch {
    // Ignore audio context restriction errors
  }
}

function AvatarThumb({
  src,
  alt,
  initials,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
}: {
  src: string;
  alt: string;
  initials: string;
  sizeClass?: string;
  textClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  if (!src || imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-slate-700 text-white font-bold flex items-center justify-center shrink-0 border border-slate-600 ${textClass}`}
        aria-label={alt}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} rounded-full object-cover shrink-0 border border-slate-600`}
    />
  );
}

export function SimulatorView({
  segment,
  channel,
  crm,
  learnedItems,
  learnedContext,
  businessProfile,
  onOpenBusinessProfile,
  onAddLearnedItem,
  onRemoveLearnedItem,
  onClearLearnedItems,
  focusScenarioId,
}: SimulatorViewProps) {
  const allScenarios: SimulatorScenarioConfig[] = [
    ...learnedItems.map((item) => item.scenario),
    ...SIMULATOR_SCENARIOS,
  ];

  const initialScenario =
    (focusScenarioId ? allScenarios.find((s) => s.id === focusScenarioId) : undefined) ??
    learnedItems[0]?.scenario ??
    SIMULATOR_SCENARIOS[0];

  const [scenarioId, setScenarioId] = useState<string>(initialScenario.id);
  const [messages, setMessages] = useState<SimulatorMessage[]>(initialScenario.initialHistory);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<'active' | 'warm' | 'ghosted'>('active');
  const [ropFeedback, setRopFeedback] = useState<string>(initialScenario.initialRopHint);
  const [score, setScore] = useState<number>(50);
  const [streak, setStreak] = useState<number>(0);
  const [checkpoints, setCheckpoints] = useState<TurnCheckpoint[]>([]);
  const [clientThought, setClientThought] = useState<string | null>(null);
  const [tacticUsed, setTacticUsed] = useState<string | null>(null);
  const [matchedKnowledge, setMatchedKnowledge] = useState<string[]>([]);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Панель загрузки своего скрипта или беседы
  const [showLearnPanel, setShowLearnPanel] = useState(false);
  const [learnText, setLearnText] = useState('');
  const [learnKind, setLearnKind] = useState<'auto' | LearnedMaterialKind>('auto');
  const [isLearning, setIsLearning] = useState(false);
  const [learnError, setLearnError] = useState<string | null>(null);
  const [learnNotice, setLearnNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentScenario =
    allScenarios.find((s) => s.id === scenarioId) ?? SIMULATOR_SCENARIOS[0];
  const currentLearnedItem = learnedItems.find((item) => item.id === currentScenario.id);
  const currentAvatar = getScenarioAvatar(currentScenario.id, currentScenario.label);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading, status, streamingReply]);

  const selectScenario = (id: string, listOverride?: SimulatorScenarioConfig[]) => {
    const pool = listOverride ?? allScenarios;
    const found = pool.find((s) => s.id === id) ?? SIMULATOR_SCENARIOS[0];
    setScenarioId(found.id);
    setMessages(found.initialHistory);
    setStatus('active');
    setScore(50);
    setStreak(0);
    setCheckpoints([]);
    setClientThought(null);
    setTacticUsed(null);
    setMatchedKnowledge([]);
    setStreamingReply(null);
    setError(null);
    setRopFeedback(found.initialRopHint);
  };

  useEffect(() => {
    if (focusScenarioId) {
      const target = allScenarios.find((s) => s.id === focusScenarioId);
      if (target && target.id !== scenarioId) {
        selectScenario(target.id);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusScenarioId]);

  const handleRewindTurn = () => {
    if (checkpoints.length === 0 || isLoading) return;
    const prev = checkpoints[checkpoints.length - 1];
    setMessages(prev.messages);
    setStatus(prev.status);
    setRopFeedback(prev.ropFeedback);
    setScore(prev.score);
    setStreak(prev.streak);
    setClientThought(prev.clientThought);
    setTacticUsed(prev.tacticUsed);
    setMatchedKnowledge(prev.matchedKnowledge);
    setCheckpoints((stack) => stack.slice(0, -1));
    setError(null);
  };

  const handleLearnFileUpload = async (file: File) => {
    setLearnError(null);
    if (file.size > 2 * 1024 * 1024) {
      setLearnError('Файл слишком большой (максимум 2 МБ).');
      return;
    }
    try {
      const content = (await file.text()).trim();
      if (content.length < 20) {
        setLearnError('Файл пустой или содержит слишком мало текста.');
        return;
      }
      setLearnText(content.slice(0, 20000));
    } catch {
      setLearnError('Не удалось прочитать файл.');
    }
  };

  const handleLearnSubmit = async () => {
    const trimmed = learnText.trim();
    if (trimmed.length < 20 || isLearning) return;

    setIsLearning(true);
    setLearnError(null);
    setLearnNotice(null);

    try {
      const data = await postApi<LearnMaterialResponse>('/api/learn-material', {
        text: trimmed,
        kind: learnKind,
        segment,
        channel,
        crm,
      } satisfies LearnMaterialRequest);

      if (!data.item?.scenario) {
        throw new Error('Не удалось обучиться на загруженном материале.');
      }

      onAddLearnedItem(data.item);
      setLearnText('');
      setShowLearnPanel(false);
      setLearnNotice(data.item.summary);
      selectScenario(data.item.scenario.id, [data.item.scenario, ...allScenarios]);
    } catch (err) {
      setLearnError(
        err instanceof Error ? err.message : 'Ошибка обработки скрипта или беседы.'
      );
    } finally {
      setIsLearning(false);
    }
  };

  const handleDeleteLearned = (id: string) => {
    onRemoveLearnedItem(id);
    if (scenarioId === id) {
      const remaining = learnedItems.filter((item) => item.id !== id).map((i) => i.scenario);
      const fallback = remaining[0] ?? SIMULATOR_SCENARIOS[0];
      selectScenario(fallback.id, [...remaining, ...SIMULATOR_SCENARIOS]);
    }
  };

  const handleExportKnowledge = () => {
    const payload = JSON.stringify(learnedItems, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reanimator_knowledge_base.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleClearKnowledge = () => {
    onClearLearnedItems();
    if (currentScenario.isLearned) {
      selectScenario(SIMULATOR_SCENARIOS[0].id, SIMULATOR_SCENARIOS);
    }
    setLearnNotice(null);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isLoading || status === 'ghosted') return;

    const snapshot: TurnCheckpoint = {
      messages,
      status,
      ropFeedback,
      score,
      streak,
      clientThought,
      tacticUsed,
      matchedKnowledge,
    };

    const nextHistory: SimulatorMessage[] = [...messages, { role: 'manager', text }];
    setMessages(nextHistory);
    setInput('');
    setStreamingReply(null);
    setIsLoading(true);
    setError(null);

    try {
      const data = await streamSimulatorTurn(
        {
          scenarioId: currentScenario.id,
          segment,
          channel,
          crm,
          history: messages,
          managerMessage: text,
          currentScore: score,
          customScenario: currentScenario.isLearned ? currentScenario : undefined,
          learnedContext,
          businessProfile,
        } satisfies SimulatorTurnRequest,
        (partialReply) => {
          setStreamingReply(partialReply);
        }
      );

      if (!data.status) {
        throw new Error('Ошибка симулятора.');
      }

      setCheckpoints((prev) => [...prev, snapshot].slice(-6));
      setStreamingReply(null);
      if (data.clientReply) {
        setMessages((prev) => [...prev, { role: 'client', text: data.clientReply! }]);
      }
      setStatus(data.status);
      setRopFeedback(data.ropFeedback);
      setClientThought(data.clientThought ?? null);
      setTacticUsed(data.tacticUsed ?? null);
      setMatchedKnowledge(Array.isArray(data.matchedKnowledge) ? data.matchedKnowledge : []);

      const nextScore =
        typeof data.score === 'number'
          ? Math.max(0, Math.min(100, Math.round(data.score)))
          : Math.max(0, Math.min(100, score + data.scoreDelta));
      setScore(nextScore);
      setStreak((prev) => (data.scoreDelta >= 4 ? prev + 1 : data.scoreDelta < 0 ? 0 : prev));

      if (soundEnabled) {
        playFeedbackTone(
          data.status === 'warm' ? 'win' : data.status === 'ghosted' ? 'ghost' : 'reply'
        );
      }
    } catch (err) {
      setStreamingReply(null);
      setMessages(messages);
      setInput((current) => (current ? current : text));
      setError(err instanceof Error ? err.message : 'Ошибка соединения.');
    } finally {
      setIsLoading(false);
    }
  };

  const patience = getPatienceMeta(score, status);
  const rank = getNegotiatorRank(score);
  const channelName =
    channel === 'telegram' ? 'Telegram' : channel === 'max' ? 'MAX' : 'Wazzup';
  const pulseState: 'flat' | 'active' | 'warning' =
    status === 'ghosted'
      ? 'flat'
      : status === 'warm' || score >= 65
        ? 'active'
        : 'warning';

  const presenceLine =
    streamingReply !== null || isLoading
      ? 'печатает…'
      : status === 'ghosted'
        ? 'был(а) только что · игнор'
        : status === 'warm'
          ? 'готов к созвону'
          : `в сети · ${channelName}`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Левая тактическая панель */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Тренажер «Дожми без дожима»
            </h1>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Живой спарринг в {channelName} ({crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM'}) на кейсах СПИН, К. Восса, Д. Кэмпа и ваших скриптах.
            </p>
          </div>
          {onOpenBusinessProfile ? (
            <button
              type="button"
              onClick={onOpenBusinessProfile}
              title="Настроить паспорт бизнеса и лимит скидки"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Briefcase className="w-3.5 h-3.5 text-blue-700" />
              {businessProfile ? countFilledBusinessBlocks(businessProfile) : 0}/5
            </button>
          ) : null}
        </div>

        {/* Игровая панель: Пульс доверия + Ранг + Комбо */}
        <div className="p-3.5 bg-[#0F172A] text-white rounded-xl space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-300 font-medium">Терпение клиента</span>
            <span className="font-mono font-bold text-white tabular-nums">{score} / 100</span>
          </div>
          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${patience.barClass}`}
              style={{ width: `${Math.max(4, score)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
            <span className="text-slate-300">
              Статус: <strong className="text-white">{patience.label}</strong>
            </span>
            <span className="text-emerald-400 font-semibold">
              {rank}
              {streak >= 2 ? ` · Комбо ×${streak}` : ''}
            </span>
          </div>
        </div>

        {/* Блок обучения на скрипте / беседе */}
        <div className="border border-blue-200 bg-blue-50/50 rounded-lg p-3 space-y-2.5">
          <button
            type="button"
            onClick={() => setShowLearnPanel((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-xs font-bold text-blue-900 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-blue-700" />
              Обучить на скрипте или беседе
            </span>
            {showLearnPanel ? (
              <ChevronUp className="w-4 h-4 text-blue-700" />
            ) : (
              <ChevronDown className="w-4 h-4 text-blue-700" />
            )}
          </button>

          {learnNotice && !showLearnPanel ? (
            <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md p-2 leading-relaxed">
              {learnNotice}
            </p>
          ) : null}

          {showLearnPanel ? (
            <div className="space-y-2.5 pt-1">
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Загрузите скрипт продаж или переписку — ИИ запомнит точные цифры, возражения и создаст живого клиента для спарринга.
              </p>

              <div className="grid grid-cols-3 gap-1 p-0.5 bg-white border border-slate-200 rounded-md">
                {(
                  [
                    { id: 'auto', label: 'Авто' },
                    { id: 'script', label: 'Скрипт' },
                    { id: 'dialogue', label: 'Беседа' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLearnKind(item.id)}
                    className={`py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                      learnKind === item.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,text/plain"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleLearnFileUpload(file);
                  e.target.value = '';
                }}
              />

              <textarea
                value={learnText}
                onChange={(e) => setLearnText(e.target.value)}
                rows={4}
                placeholder="Вставьте скрипт продаж (оффер, ответы на «дорого/подумаю») или переписку «Клиент: ... Менеджер: ...»"
                className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 resize-y"
              />

              {learnError ? <p className="text-[11px] text-red-700">{learnError}</p> : null}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Файл
                </button>
                <button
                  type="button"
                  disabled={learnText.trim().length < 20 || isLearning}
                  onClick={() => void handleLearnSubmit()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors cursor-pointer"
                >
                  {isLearning ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Изучаю...
                    </>
                  ) : (
                    'Изучить и создать кейс'
                  )}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* База знаний из загруженных материалов */}
        {learnedItems.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">
                База знаний ({learnedItems.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportKnowledge}
                  title="Экспорт базы в JSON"
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Экспорт
                </button>
                <button
                  type="button"
                  onClick={handleClearKnowledge}
                  className="px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 rounded cursor-pointer"
                >
                  Очистить
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {learnedItems.map((item) => (
                <div key={item.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectScenario(item.scenario.id)}
                    className={`flex-1 text-left px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer truncate ${
                      scenarioId === item.scenario.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-blue-50/40 text-slate-800 border-blue-200 hover:bg-blue-50'
                    }`}
                  >
                    {item.scenario.label}
                  </button>
                  <button
                    type="button"
                    title="Удалить из памяти"
                    onClick={() => handleDeleteLearned(item.id)}
                    className="p-2 text-slate-400 hover:text-red-600 bg-slate-50 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* Базовые клиенты с портретами */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-600">
            Клиенты для спарринга ({SIMULATOR_SCENARIOS.length})
          </span>
          <div className="space-y-1.5">
            {SIMULATOR_SCENARIOS.map((sc) => {
              const av = getScenarioAvatar(sc.id, sc.label);
              const isSelected = scenarioId === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => selectScenario(sc.id)}
                  className={`w-full flex items-center gap-2.5 text-left px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F172A] text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <AvatarThumb
                    src={av.src}
                    alt={av.alt}
                    initials={av.initials}
                    sizeClass="w-7 h-7"
                    textClass="text-[11px]"
                  />
                  <span className="truncate">{sc.label}</span>
                </button>
              );
            })}
          </div>
          <div className="pt-1.5 space-y-1">
            <div className="text-[11px] font-semibold text-blue-700">
              {currentScenario.methodology}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {currentScenario.profile}
            </p>
            {currentLearnedItem && currentLearnedItem.winningPhrases.length > 0 ? (
              <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg space-y-1 mt-1.5">
                <div className="text-[11px] font-semibold text-emerald-900">
                  Выученные приёмы из материала:
                </div>
                <ul className="text-[11px] text-emerald-800 space-y-0.5 list-disc list-inside">
                  {currentLearnedItem.winningPhrases.slice(0, 2).map((phrase, idx) => (
                    <li key={idx}>{phrase}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>

        {/* Разбор РОПа и скрытые мысли */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">Разбор РОПа</span>
            {tacticUsed ? (
              <span className="text-[11px] font-semibold text-blue-700 truncate max-w-[200px]">
                {tacticUsed}
              </span>
            ) : null}
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed">
            {ropFeedback}
          </div>

          {clientThought ? (
            <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg text-xs text-amber-950 leading-relaxed">
              <span className="font-semibold">Скрытая мысль клиента: </span>
              {clientThought}
            </div>
          ) : null}

          {matchedKnowledge.length > 0 ? (
            <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg text-[11px] text-emerald-900 space-y-1">
              <div className="font-semibold">Сработало из вашей базы знаний:</div>
              <ul className="list-disc list-inside space-y-0.5">
                {matchedKnowledge.map((mk, idx) => (
                  <li key={idx}>{mk}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>

      {/* Правое окно: Скин живого мессенджера */}
      <div className="lg:col-span-8 bg-[#0E1621] border border-slate-800 rounded-xl shadow-sm flex flex-col min-h-[600px] overflow-hidden">
        {/* Шапка мессенджера с портретом, статусом и живым ЭКГ-пульсом */}
        <div className="px-5 py-3.5 bg-[#17212B] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarThumb
              src={currentAvatar.src}
              alt={currentAvatar.alt}
              initials={currentAvatar.initials}
              sizeClass="w-10 h-10"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white truncate">
                  {currentAvatar.name}
                </span>
                <span className="text-xs text-slate-400 hidden sm:inline truncate">
                  · {currentAvatar.role}
                </span>
              </div>
              <div
                className={`text-xs font-medium ${
                  streamingReply !== null || isLoading
                    ? 'text-emerald-400'
                    : status === 'ghosted'
                      ? 'text-red-400'
                      : status === 'warm'
                        ? 'text-emerald-400'
                        : 'text-sky-400'
                }`}
              >
                {presenceLine}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block pr-1">
              <DealPulseEcg state={pulseState} width={84} height={22} />
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              title={soundEnabled ? 'Выключить звуки' : 'Включить звуки'}
              className="p-2 text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              disabled={checkpoints.length === 0 || isLoading}
              onClick={handleRewindTurn}
              title="Откатить последний ход назад"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-300 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Откатить ход
            </button>

            <button
              type="button"
              onClick={() => selectScenario(scenarioId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Сбросить
            </button>
          </div>
        </div>

        {/* Поле переписки */}
        <div className="flex-1 p-5 space-y-3.5 overflow-y-auto max-h-[460px] messenger-canvas">
          {messages.map((msg, idx) => {
            const msgMinute = String(4 + idx * 3).padStart(2, '0');
            return (
              <div
                key={idx}
                className={`flex ${msg.role === 'manager' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed shadow-2xs ${
                    msg.role === 'manager'
                      ? 'bg-[#2B5278] text-white rounded-tr-sm'
                      : 'bg-[#182533] border border-slate-700/70 text-slate-100 rounded-tl-sm'
                  }`}
                >
                  <div
                    className={`text-[11px] font-semibold mb-0.5 ${
                      msg.role === 'manager' ? 'text-sky-200' : 'text-emerald-400'
                    }`}
                  >
                    {msg.role === 'manager' ? 'Вы (Менеджер)' : currentAvatar.name}
                  </div>
                  <div>{msg.text}</div>
                  <div
                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono tabular-nums ${
                      msg.role === 'manager' ? 'text-sky-200/80' : 'text-slate-400'
                    }`}
                  >
                    <span>14:{msgMinute}</span>
                    {msg.role === 'manager' ? (
                      <CheckCheck className="w-3.5 h-3.5 text-sky-300" />
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {streamingReply !== null ? (
            <div className="flex justify-start">
              <div className="max-w-[82%] px-4 py-2.5 rounded-2xl rounded-tl-sm text-sm leading-relaxed bg-[#182533] border border-emerald-500/40 text-slate-100">
                <div className="text-[11px] font-semibold mb-0.5 text-emerald-400">
                  {currentAvatar.name} печатает…
                </div>
                {streamingReply}
              </div>
            </div>
          ) : null}

          {status === 'ghosted' ? (
            <div className="p-4 rounded-xl bg-red-950/60 border border-red-800/70 text-center space-y-2.5">
              <div className="text-xs font-bold text-red-200">
                Прочитано · {currentAvatar.name} перестал отвечать (игнор)
              </div>
              <div className="text-xs text-red-200/80">
                Итоговый ранг: {rank} · Оценка: {score}/100. Откатите последний ход или начните заново.
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                {checkpoints.length > 0 ? (
                  <button
                    type="button"
                    onClick={handleRewindTurn}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Откатить ход и переиграть
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => selectScenario(scenarioId)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
                >
                  Начать заново
                </button>
              </div>
            </div>
          ) : null}

          {status === 'warm' ? (
            <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-700/70 text-center space-y-1.5">
              <div className="text-xs font-bold text-emerald-300">
                Сделка реанимирована! {currentAvatar.name} готов к следующему шагу
              </div>
              <div className="text-xs text-emerald-100/85">
                Итог: {score}/100 · Ранг: {rank}
                {streak >= 2 ? ` · Лучшая серия: Комбо ×${streak}` : ''}
              </div>
            </div>
          ) : null}

          {isLoading && streamingReply === null ? (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              {currentAvatar.name} читает сообщение и обдумывает ответ…
            </div>
          ) : null}

          {error ? <p className="text-xs text-red-400">{error}</p> : null}
          <div ref={chatEndRef} />
        </div>

        {/* Поле ввода в стиле мессенджера */}
        <div className="p-4 bg-[#17212B] border-t border-slate-800 flex items-center gap-3">
          <input
            type="text"
            value={input}
            disabled={status === 'ghosted' || isLoading}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              status === 'ghosted'
                ? 'Клиент ушел в игнор — откатите ход или сбросьте чат'
                : `Написать ${currentAvatar.name} (1–2 живых предложения без стоп-слов)...`
            }
            className="flex-1 px-4 py-2.5 text-sm text-white placeholder:text-slate-400 bg-[#0E1621] border border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60"
          />
          <button
            type="button"
            disabled={!input.trim() || status === 'ghosted' || isLoading}
            onClick={() => void handleSend()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-800 disabled:text-slate-500 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Отправить
          </button>
        </div>
      </div>
    </div>
  );
}
