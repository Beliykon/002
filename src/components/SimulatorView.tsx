import { useState } from 'react';
import { Loader2, RotateCcw, Send } from 'lucide-react';
import { postApi } from '../utils/api';
import type {
  CrmSystem,
  MessengerChannel,
  SalesSegment,
  SimulatorMessage,
  SimulatorTurnRequest,
  SimulatorTurnResponse,
} from '../types/reanimator';

interface SimulatorViewProps {
  segment: SalesSegment;
  channel: MessengerChannel;
  crm: CrmSystem;
}

interface ScenarioConfig {
  id: string;
  label: string;
  profile: string;
  initialHistory: SimulatorMessage[];
}

const SIMULATOR_SCENARIOS: ScenarioConfig[] = [
  {
    id: 'price_shock',
    label: 'После цены в лоб (4 дня тишины)',
    profile: 'Собственник бизнеса · обжёгся на прошлых подрядчиках, считает маржу и не терпит дожима.',
    initialHistory: [
      { role: 'client', text: 'Добрый день, подскажите стоимость настройки и сопровождения под ключ?' },
      { role: 'manager', text: 'Здравствуйте! От 120 000 рублей в месяц. Когда удобно стартовать?' },
      { role: 'client', text: 'Понял, спасибо.' },
    ],
  },
  {
    id: 'kp_ghost',
    label: 'Молчит 9 дней после КП в Битрикс24',
    profile: 'Коммерческий директор · перегружен текучкой и боится, что менеджеры саботируют внедрение.',
    initialHistory: [
      { role: 'manager', text: 'Добрый день! Направил коммерческое предложение в чат, ознакомьтесь пожалуйста.' },
      { role: 'client', text: 'Ок, передал руководителю, посмотрим на неделе.' },
    ],
  },
  {
    id: 'competitor',
    label: 'Сравнивает с подрядчиком подешевле',
    profile: 'Владелец компании · смотрит на окупаемость с первой недели и ищет скрытые риски.',
    initialHistory: [
      { role: 'client', text: 'У вас дороже на 30%, чем нам сейчас предлагают другие ребята.' },
      { role: 'manager', text: 'Ну у нас качество лучше и подход индивидуальный!' },
    ],
  },
];

export function SimulatorView({ segment, channel, crm }: SimulatorViewProps) {
  const [scenarioId, setScenarioId] = useState<string>('price_shock');
  const [messages, setMessages] = useState<SimulatorMessage[]>(
    SIMULATOR_SCENARIOS[0].initialHistory
  );
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<'active' | 'warm' | 'ghosted'>('active');
  const [ropFeedback, setRopFeedback] = useState<string>(
    'Перед вами занятой предприниматель. Не давите, не зовите сразу на созвон и снимите его риски по деньгам и времени команды за 2–3 живых сообщения.'
  );
  const [score, setScore] = useState<number>(50);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectScenario = (id: string) => {
    const found = SIMULATOR_SCENARIOS.find((s) => s.id === id) ?? SIMULATOR_SCENARIOS[0];
    setScenarioId(found.id);
    setMessages(found.initialHistory);
    setStatus('active');
    setScore(50);
    setError(null);
    setRopFeedback(
      'Перед вами занятой предприниматель. Проведите диалог за 2–3 шага: без давления и шаблонов, с опорой на его деньги, время и нагрузку команды.'
    );
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isLoading || status === 'ghosted') return;

    const nextHistory: SimulatorMessage[] = [...messages, { role: 'manager', text }];
    setMessages(nextHistory);
    setInput('');
    setIsLoading(true);
    setError(null);

    try {
      const data = await postApi<SimulatorTurnResponse>('/api/simulate-turn', {
        scenarioId,
        segment,
        channel,
        crm,
        history: messages,
        managerMessage: text,
      } satisfies SimulatorTurnRequest);

      if (!data.status) {
        throw new Error('Ошибка симулятора.');
      }

      if (data.clientReply) {
        setMessages((prev) => [...prev, { role: 'client', text: data.clientReply! }]);
      }
      setStatus(data.status);
      setRopFeedback(data.ropFeedback);
      setScore((prev) => Math.max(0, Math.min(100, prev + data.scoreDelta)));
    } catch (err) {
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
            Практика для стажеров в среде {channelName} ({crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM'}).
            Если начать давить или писать штампы — AI-клиент реально пропадает из чата.
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-600">
            Выберите кейс тренировки
          </span>
          <div className="space-y-1.5">
            {SIMULATOR_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => selectScenario(sc.id)}
                className={`w-full text-left px-3 py-2.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  scenarioId === sc.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 leading-relaxed pt-1">
            {(SIMULATOR_SCENARIOS.find((s) => s.id === scenarioId) ?? SIMULATOR_SCENARIOS[0]).profile}
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-600">Оценка РОПа:</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {score} / 100
            </span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 leading-relaxed">
            {ropFeedback}
          </div>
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

          {isLoading ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Предприниматель читает и обдумывает ответ...
            </div>
          ) : null}

          {error ? <p className="text-xs text-red-700">{error}</p> : null}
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
