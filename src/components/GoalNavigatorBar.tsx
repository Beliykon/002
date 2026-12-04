import { useEffect, useRef, useState } from 'react';
import {
  BadgePercent,
  Briefcase,
  ChevronDown,
  ClipboardList,
  Compass,
  Database,
  Globe,
  Layers,
  MessageSquareHeart,
  PlugZap,
  ShieldCheck,
  Swords,
} from 'lucide-react';

export type QuickGoalId =
  | 'reanimate_chat'
  | 'client_recon'
  | 'batch_crm'
  | 'check_draft'
  | 'defend_margin'
  | 'cascade_plan'
  | 'simulator'
  | 'shift_audit'
  | 'business_passport'
  | 'connect_crm';

interface GoalItem {
  id: QuickGoalId;
  wantText: string;
  targetLabel: string;
  helperText: string;
  Icon: typeof MessageSquareHeart;
  accentClass: string;
}

interface GoalGroup {
  groupTitle: string;
  items: GoalItem[];
}

const GOAL_GROUPS: GoalGroup[] = [
  {
    groupTitle: '1. Вернуть клиента и разведка',
    items: [
      {
        id: 'reanimate_chat',
        wantText: 'Клиент замолчал после цены или КП — нужно вернуть',
        targetLabel: 'Реаниматор чатов',
        helperText: 'Вставьте чат, скрин или голосовое → получите диагноз и 3 точных ответа.',
        Icon: MessageSquareHeart,
        accentClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      },
      {
        id: 'client_recon',
        wantText: 'Пробить сайт или компанию клиента перед касанием',
        targetLabel: 'ИИ-Разведка в сети',
        helperText: 'Соберёт досье по сайту и напишет персонализированное сообщение с фактом.',
        Icon: Globe,
        accentClass: 'text-blue-700 bg-blue-50 border-blue-200',
      },
      {
        id: 'batch_crm',
        wantText: 'Зависло сразу много сделок — разобрать списком',
        targetLabel: 'База CRM',
        helperText: 'Загрузите таблицу из Excel, amoCRM или Битрикс24 → ответы сразу для всех.',
        Icon: Database,
        accentClass: 'text-slate-700 bg-slate-100 border-slate-200',
      },
    ],
  },
  {
    groupTitle: '2. Отстоять цену и дожать мягко',
    items: [
      {
        id: 'check_draft',
        wantText: 'Проверить своё сообщение до отправки клиенту',
        targetLabel: 'Анти-слив: Черновик',
        helperText: 'Найдёт стоп-слова вроде «актуально», уберёт занудство и перепишет живее.',
        Icon: ShieldCheck,
        accentClass: 'text-blue-700 bg-blue-50 border-blue-200',
      },
      {
        id: 'defend_margin',
        wantText: 'Просят скидку — хочу отказать и сохранить маржу',
        targetLabel: 'Анти-слив: Защитник маржи',
        helperText: 'Посчитает потерю прибыли в рублях и даст 3 ответа на замену скидки бонусом.',
        Icon: BadgePercent,
        accentClass: 'text-amber-700 bg-amber-50 border-amber-200',
      },
      {
        id: 'cascade_plan',
        wantText: 'Молчит давно — нужен план касаний на 10 дней',
        targetLabel: 'Анти-слив: Каскад 1→4→10',
        helperText: 'Соберёт серию из 3 касаний со сменой канала без спама и давления.',
        Icon: Layers,
        accentClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
      },
    ],
  },
  {
    groupTitle: '3. Обучение, контроль и настройка',
    items: [
      {
        id: 'simulator',
        wantText: 'Потренировать менеджера на сложном ИИ-клиенте',
        targetLabel: 'Тренажер',
        helperText: 'Живой спарринг против «Дорого» и «Подумаю» с оценкой РОПа за каждый шаг.',
        Icon: Swords,
        accentClass: 'text-purple-700 bg-purple-50 border-purple-200',
      },
      {
        id: 'shift_audit',
        wantText: 'Проверить переписки команды за день и найти слив',
        targetLabel: 'История и аудит смены',
        helperText: 'Разберёт логи смены, посчитает потери в рублях и покажет ошибки каждого.',
        Icon: ClipboardList,
        accentClass: 'text-rose-700 bg-rose-50 border-rose-200',
      },
      {
        id: 'business_passport',
        wantText: 'Настроить программу под свою компанию и нишу',
        targetLabel: 'Паспорт бизнеса',
        helperText: 'Задайте макс. скидку, бонусы и кейсы — или выберите готовый пресет за 1 клик.',
        Icon: Briefcase,
        accentClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      },
      {
        id: 'connect_crm',
        wantText: 'Подключить amoCRM / Битрикс24 или прочитать гид',
        targetLabel: 'Подключение и гид',
        helperText: 'Инструкция по каждой вкладке и пошаговое подключение вашей CRM.',
        Icon: PlugZap,
        accentClass: 'text-slate-700 bg-slate-100 border-slate-200',
      },
    ],
  },
];

interface GoalNavigatorBarProps {
  currentLabel: string;
  onSelectGoal: (goalId: QuickGoalId) => void;
}

export function GoalNavigatorBar({ currentLabel, onSelectGoal }: GoalNavigatorBarProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative z-20">
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-900 text-emerald-400 shrink-0">
            <Compass className="w-4 h-4" />
          </span>
          <div>
            <span className="font-bold text-slate-900">Навигатор задач «Хочешь → Нажми»:</span>{' '}
            <span className="text-slate-500 hidden sm:inline">
              выберите, что нужно сделать сейчас — сразу откроется нужный инструмент
            </span>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
          className={`inline-flex items-center justify-between gap-2.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer min-w-[240px] sm:min-w-[290px] ${
            isOpen
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 hover:bg-slate-100 text-slate-900 border-slate-300'
          }`}
        >
          <span className="truncate">Сейчас открыто: {currentLabel}</span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 transition-transform ${
              isOpen ? 'rotate-180 text-emerald-400' : 'text-slate-500'
            }`}
          />
        </button>
      </div>

      {isOpen ? (
        <div className="absolute left-0 right-0 mt-2 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 sm:p-5 max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {GOAL_GROUPS.map((group) => (
              <div key={group.groupTitle} className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  {group.groupTitle}
                </div>
                <div className="space-y-2">
                  {group.items.map((item) => {
                    const Icon = item.Icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          onSelectGoal(item.id);
                        }}
                        className="w-full text-left p-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors flex items-start gap-3 cursor-pointer group"
                      >
                        <span
                          className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 mt-0.5 ${item.accentClass}`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="min-w-0 space-y-0.5">
                          <span className="block text-xs font-bold text-slate-900 group-hover:text-blue-800 leading-snug">
                            {item.wantText}
                          </span>
                          <span className="block text-[11px] font-semibold text-blue-700">
                            → Нажать: {item.targetLabel}
                          </span>
                          <span className="block text-[11px] text-slate-500 leading-relaxed">
                            {item.helperText}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
