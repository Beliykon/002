import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  RotateCcw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { SIMULATOR_SCENARIOS } from '../data/simulatorPlaybooks';
import { postApi, streamSimulatorTurn } from '../utils/api';
import type {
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
  onAddLearnedItem: (item: LearnedMaterialItem) => void;
  onRemoveLearnedItem: (id: string) => void;
  onClearLearnedItems: () => void;
}

export function SimulatorView({
  segment,
  channel,
  crm,
  learnedItems,
  learnedContext,
  onAddLearnedItem,
  onRemoveLearnedItem,
  onClearLearnedItems,
}: SimulatorViewProps) {
  const allScenarios: SimulatorScenarioConfig[] = [
    ...learnedItems.map((item) => item.scenario),
    ...SIMULATOR_SCENARIOS,
  ];

  const [scenarioId, setScenarioId] = useState<string>(
    learnedItems[0]?.scenario.id ?? SIMULATOR_SCENARIOS[0].id
  );
  const [messages, setMessages] = useState<SimulatorMessage[]>(
    (learnedItems[0]?.scenario ?? SIMULATOR_SCENARIOS[0]).initialHistory
  );
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<'active' | 'warm' | 'ghosted'>('active');
  const [ropFeedback, setRopFeedback] = useState<string>(
    (learnedItems[0]?.scenario ?? SIMULATOR_SCENARIOS[0]).initialRopHint
  );
  const [score, setScore] = useState<number>(50);
  const [clientThought, setClientThought] = useState<string | null>(null);
  const [tacticUsed, setTacticUsed] = useState<string | null>(null);
  const [matchedKnowledge, setMatchedKnowledge] = useState<string[]>([]);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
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
    setClientThought(null);
    setTacticUsed(null);
    setMatchedKnowledge([]);
    setStreamingReply(null);
    setError(null);
    setRopFeedback(found.initialRopHint);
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
        } satisfies SimulatorTurnRequest,
        (partialReply) => {
          setStreamingReply(partialReply);
        }
      );

      if (!data.status) {
        throw new Error('Ошибка симулятора.');
      }

      setStreamingReply(null);
      if (data.clientReply) {
        setMessages((prev) => [...prev, { role: 'client', text: data.clientReply! }]);
      }
      setStatus(data.status);
      setRopFeedback(data.ropFeedback);
      setClientThought(data.clientThought ?? null);
      setTacticUsed(data.tacticUsed ?? null);
      setMatchedKnowledge(Array.isArray(data.matchedKnowledge) ? data.matchedKnowledge : []);
      setScore((prev) =>
        typeof data.score === 'number'
          ? Math.max(0, Math.min(100, Math.round(data.score)))
          : Math.max(0, Math.min(100, prev + data.scoreDelta))
      );
    } catch (err) {
      setStreamingReply(null);
      setMessages(messages);
      setInput((current) => (current ? current : text));
      setError(err instanceof Error ? err.message : 'Ошибка соединения.');
    } finally {
      setIsLoading(false);
    }
  };

  const statusLabel =
    status === 'warm'
      ? { text: 'Клиент прогрет', cls: 'text-emerald-700' }
      : status === 'ghosted'
        ? { text: 'Клиент ушел в игнор', cls: 'text-red-700' }
        : { text: 'Диалог идет', cls: 'text-blue-700' };

  const channelName =
    channel === 'telegram' ? 'Telegram' : channel === 'max' ? 'MAX' : 'Wazzup';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 shadow-2xs space-y-5">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Тренажер «Дожми без дожима»
          </h1>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Живые диалоги по методикам СПИН, К. Восса, Д. Кэмпа и вашим загруженным материалам в {channelName} ({crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM'}).
          </p>
        </div>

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
                Загрузите скрипт продаж или реальную переписку — ИИ запомнит возражения, цифры и рабочие приёмы и создаст кейс для тренировки.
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
                rows={5}
                placeholder="Вставьте скрипт продаж (оффер, ответы на «дорого/подумаю») или реальную переписку «Клиент: ... Менеджер: ...»"
                className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 resize-y"
              />

              {learnError ? (
                <p className="text-[11px] text-red-700">{learnError}</p>
              ) : null}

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

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-600">
            Базовые кейсы ({SIMULATOR_SCENARIOS.length})
          </span>
          <div className="space-y-1.5">
            {SIMULATOR_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => selectScenario(sc.id)}
                className={`w-full text-left px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  scenarioId === sc.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <div className="pt-1.5 space-y-1.5">
            <div className="text-[11px] font-semibold text-blue-700">
              {currentScenario.methodology}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {currentScenario.profile}
            </p>
            {currentLearnedItem && currentLearnedItem.winningPhrases.length > 0 ? (
              <div className="p-2.5 bg-emerald-50/60 border border-emerald-200 rounded-lg space-y-1">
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

        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">Оценка РОПа:</span>
            <div className="flex items-center gap-2">
              {tacticUsed ? (
                <span className="text-[11px] font-semibold text-blue-800 bg-blue-50 px-2 py-0.5 rounded">
                  {tacticUsed}
                </span>
              ) : null}
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {score} / 100
              </span>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed">
            {ropFeedback}
          </div>

          {clientThought ? (
            <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-950 leading-relaxed">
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

      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl shadow-2xs flex flex-col min-h-[520px]">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold text-slate-900">{channelName}</span>
            <span className="text-slate-300">·</span>
            <span className={`font-bold ${statusLabel.cls}`}>{statusLabel.text}</span>
          </div>
          <button
            type="button"
            onClick={() => selectScenario(scenarioId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Сбросить чат
          </button>
        </div>

        <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[420px] bg-slate-50/40">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex ${msg.role === 'manager' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] px-4 py-2.5 rounded-xl text-sm leading-relaxed ${
                  msg.role === 'manager'
                    ? 'bg-blue-700 text-white'
                    : 'bg-white border border-slate-200 text-slate-900'
                }`}
              >
                <div
                  className={`text-[11px] font-semibold mb-0.5 ${
                    msg.role === 'manager' ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  {msg.role === 'manager' ? 'Вы (Менеджер)' : 'Клиент'}
                </div>
                {msg.text}
              </div>
            </div>
          ))}

          {streamingReply !== null ? (
            <div className="flex justify-start">
              <div className="max-w-[80%] px-4 py-2.5 rounded-xl text-sm leading-relaxed bg-white border border-blue-200 text-slate-900">
                <div className="text-[11px] font-semibold mb-0.5 text-blue-600">
                  Клиент печатает…
                </div>
                {streamingReply}
              </div>
            </div>
          ) : null}

          {status === 'ghosted' ? (
            <div className="text-center text-xs font-semibold text-red-700 py-2">
              Прочитано · Клиент перестал отвечать. Нажмите «Сбросить чат» и попробуйте другой заход.
            </div>
          ) : null}

          {status === 'warm' ? (
            <div className="text-center text-xs font-semibold text-emerald-700 py-2">
              Клиент вернулся в диалог! Можно дожимать следующий шаг или переходить к следующему кейсу.
            </div>
          ) : null}

          {isLoading && streamingReply === null ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Предприниматель читает и обдумывает ответ...
            </div>
          ) : null}

          {error ? <p className="text-xs text-red-700">{error}</p> : null}
          <div ref={chatEndRef} />
        </div>

        <div className="p-4 border-t border-slate-200 flex items-center gap-3">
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
                ? 'Клиент ушел в игнор — сбросьте чат для новой попытки'
                : 'Напишите сообщение клиенту (без стоп-слов и давления)...'
            }
            className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:bg-white disabled:opacity-60"
          />
          <button
            type="button"
            disabled={!input.trim() || status === 'ghosted' || isLoading}
            onClick={() => void handleSend()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Отправить
          </button>
        </div>
      </div>
    </div>
  );
}
