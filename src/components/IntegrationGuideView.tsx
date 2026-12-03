import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  FileSpreadsheet,
  Globe,
  MessageSquare,
  Plug,
  ShieldCheck,
} from 'lucide-react';

interface IntegrationGuideViewProps {
  onOpenBatchCrm: () => void;
  onOpenAntiSlip: () => void;
}

type GuideTab = 'bitrix24' | 'amocrm' | 'wazzup' | 'excel' | 'novpn';

interface StepBlock {
  stepNumber: number;
  title: string;
  whereToClick: string;
  whatToDo: string;
  tip?: string;
}

const GUIDE_TABS: Array<{
  id: GuideTab;
  label: string;
  time: string;
  subtitle: string;
}> = [
  {
    id: 'bitrix24',
    label: 'Битрикс24',
    time: '3 минуты',
    subtitle: 'Чтобы сделки сами подтягивались в «Утренний радар»',
  },
  {
    id: 'amocrm',
    label: 'amoCRM',
    time: '4 минуты',
    subtitle: 'Чтобы выгружать зависшие сделки одним нажатием',
  },
  {
    id: 'wazzup',
    label: 'Wazzup (WA/TG/MAX)',
    time: '3 минуты',
    subtitle: 'Чтобы отправлять одобренные сообщения в чат прямо отсюда',
  },
  {
    id: 'excel',
    label: 'Без подключений (Excel)',
    time: '30 секунд',
    subtitle: 'Самый быстрый способ без паролей, токенов и настроек',
  },
  {
    id: 'novpn',
    label: 'Работа в РФ без VPN',
    time: 'Памятка',
    subtitle: 'Как дать доступ партнёру и отделу продаж, чтобы всё открывалось',
  },
];

const STEPS_BY_TAB: Record<GuideTab, StepBlock[]> = {
  bitrix24: [
    {
      stepNumber: 1,
      title: 'Откройте раздел для подключений в Битрикс24',
      whereToClick: 'Левое меню Битрикс24 → Приложения (или «Маркет») → Разработчикам → Другое',
      whatToDo: 'Нажмите квадратную кнопку «Входящий вебхук». Если пункта «Разработчикам» не видно, попросите администратора портала открыть его на 2 минуты.',
    },
    {
      stepNumber: 2,
      title: 'Дайте доступ только к сделкам (CRM)',
      whereToClick: 'Блок «Настройка прав» внизу открывшегося окна',
      whatToDo: 'Нажмите «+ Выбрать», отметьте галочкой только «CRM (crm)» и нажмите зелёную кнопку «Сохранить» в самом низу.',
      tip: 'Лишние права (почта, задачи, диск) отмечать не нужно — для работы радара хватает одного пункта CRM.',
    },
    {
      stepNumber: 3,
      title: 'Скопируйте длинную ссылку вебхука',
      whereToClick: 'Верхнее поле «Вебхук для вызова rest api» (оно появляется сразу после сохранения)',
      whatToDo: 'Нажмите «Копировать». Ссылка выглядит примерно так: https://vasha-kompaniya.bitrix24.ru/rest/1/abc123xyz/',
    },
    {
      stepNumber: 4,
      title: 'Вставьте ссылку в «Базу CRM» и нажмите «Загрузить зависших»',
      whereToClick: 'Вкладка «База CRM» вверху экрана → кнопка «Подключить CRM / Wazzup»',
      whatToDo: 'Выберите «Битрикс24», вставьте скопированную ссылку в поле «Ссылка вебхука», выберите, сколько дней сделка молчит (например, 3 дня), и нажмите «Загрузить сделки». Готово!',
      tip: 'Ссылка хранится только пока открыта вкладка браузера — другие люди её не увидят.',
    },
  ],
  amocrm: [
    {
      stepNumber: 1,
      title: 'Откройте интеграции в вашей amoCRM',
      whereToClick: 'Левое меню amoCRM → Настройки → Интеграции (или «амоМаркет»)',
      whatToDo: 'В правом верхнем углу нажмите кнопку «+ Создать интеграцию» и выберите «Внешняя интеграция».',
    },
    {
      stepNumber: 2,
      title: 'Заполните 2 обязательных поля и включите доступ',
      whereToClick: 'Окно создания интеграции',
      whatToDo: 'Поставьте галочку «Предоставить доступ: Всем», в поле «Название» напишите «Реаниматор», в поле «Ссылка для перенаправления» вставьте адрес вашего сайта (например, https://ваш-домен.ru) и нажмите «Сохранить».',
    },
    {
      stepNumber: 3,
      title: 'Скопируйте «Долгосрочный токен» и адрес вашей amoCRM',
      whereToClick: 'Откройте вкладку «Ключи и доступы» внутри созданной интеграции',
      whatToDo: 'Нажмите кнопку «Сгенерировать долгосрочный токен» (срок можно выбрать 1 год) и скопируйте длинный набор символов. Также запомните ваш поддомен — то, что стоит до .amocrm.ru (например, rogaikopyta).',
      tip: 'Обычный «Секретный ключ» не подходит — нужен именно «Долгосрочный токен», он сразу готов к работе без программиста.',
    },
    {
      stepNumber: 4,
      title: 'Вставьте данные в «Базу CRM»',
      whereToClick: 'Вкладка «База CRM» → кнопка «Подключить CRM / Wazzup»',
      whatToDo: 'Выберите «amoCRM», введите поддомен (без https:// и без .amocrm.ru), вставьте токен и нажмите «Загрузить сделки». Зависшие сделки сразу появятся в таблице.',
    },
  ],
  wazzup: [
    {
      stepNumber: 1,
      title: 'Откройте личный кабинет Wazzup',
      whereToClick: 'Сайт app.wazzup24.com → левое меню → Настройки (или «Интеграция с CRM»)',
      whatToDo: 'Зайдите в раздел «API» или «Интеграции» под логином администратора аккаунта Wazzup.',
    },
    {
      stepNumber: 2,
      title: 'Скопируйте API-ключ и ID нужного канала',
      whereToClick: 'Блок «API-ключ» и список подключённых номеров/ботов',
      whatToDo: '1) Скопируйте API-ключ. 2) Рядом с вашим рабочим WhatsApp, Telegram или MAX скопируйте его ID канала (длинная строка вида a1b2c3d4-...).',
      tip: 'Если у вас несколько номеров, выберите тот, с которого обычно общаются менеджеры, чтобы клиент узнал переписку.',
    },
    {
      stepNumber: 3,
      title: 'Вставьте ключ и проверьте отправку без спама',
      whereToClick: 'Вкладка «База CRM» → «Подключить CRM / Wazzup» → блок «Отправка через Wazzup»',
      whatToDo: 'Вставьте API-ключ и ID канала. После того как ИИ сгенерирует сообщения в таблице, у каждой строки с номером телефона появится кнопка «Отправить в Wazzup» — вы сами решаете, кому и когда отправить.',
      tip: 'Автоматических массовых рассылок здесь специально нет: отправка идёт по одной кнопке человеком, поэтому номер не банят.',
    },
  ],
  excel: [
    {
      stepNumber: 1,
      title: 'Выгрузите зависших клиентов из CRM или откройте свою таблицу',
      whereToClick: 'Список сделок в amoCRM / Битрикс24 / Excel / Google Таблицах',
      whatToDo: 'Нужно 2–5 простых колонок: Имя клиента, Канал (WhatsApp/TG/MAX), Этап, Сколько дней молчит, О чём общались (или сумма/товар).',
    },
    {
      stepNumber: 2,
      title: 'Либо загрузите файл, либо просто скопируйте мышкой',
      whereToClick: 'Вкладка «База CRM» → «Загрузить Excel / CSV» или «Вставить таблицу»',
      whatToDo: 'Вариант А: нажмите «Загрузить Excel / CSV» и выберите файл .xlsx / .xls / .csv. Вариант Б: выделите нужные строки прямо в Excel/Google Таблице, нажмите Ctrl+C, здесь нажмите «Вставить таблицу» и Ctrl+V.',
    },
    {
      stepNumber: 3,
      title: 'Сгенерируйте ответы и сделайте их короче в 1 клик',
      whereToClick: 'Зелёная кнопка «Сгенерировать сообщения» → в строках кнопки «Короче» и «Копировать»',
      whatToDo: 'Нажмите «Сгенерировать» — получите живой заход под каждого клиента. Если текст длинноват, жмите «Короче» и копируйте прямо в мессенджер или скачайте готовую таблицу обратно в Excel.',
    },
  ],
  novpn: [
    {
      stepNumber: 1,
      title: 'Почему тестовая ссылка из конструктора требует VPN',
      whereToClick: 'Адрес вида *.run.app',
      whatToDo: 'Облачные тестовые адреса Google в России часто открываются только с VPN. Сам ваш проект легко переносится на обычный российский или европейский хостинг с вашим доменом.',
    },
    {
      stepNumber: 2,
      title: 'Режим 1: показать партнёру интерфейс прямо на GitHub (без VPN)',
      whereToClick: 'Адрес вида ваш-ник.github.io/название/',
      whatToDo: 'Выгрузите проект в GitHub — сайт откроется у любого человека в РФ без VPN. На нём сразу будут работать разбор чатов, «Анти-слив», «Защитник маржи», «Каскад 3 касаний», Excel-таблицы и базовый тренажёр.',
      tip: 'Без подключённого сервера на GitHub работает встроенный локальный алгоритм (без живой нейросети Gemini, скриншотов и прямого подключения к CRM).',
    },
    {
      stepNumber: 3,
      title: 'Режим 2: полноценный ИИ для всей команды в РФ без VPN',
      whereToClick: 'Любой недорогой зарубежный сервер (Европа, ~400 ₽/мес) + ваш домен',
      whatToDo: 'На сервер ставится готовый бэкенд проекта одной командой запуска и вписывается ваш ключ Gemini. Сотрудники и партнёр заходят на ваш обычный домен без VPN — сервер сам ходит в нейросеть и в CRM.',
    },
    {
      stepNumber: 4,
      title: 'Безопасность ваших данных',
      whereToClick: 'Проверка перед передачей ссылки',
      whatToDo: 'Ваши скрипты, история разборов и база знаний хранятся только в вашем браузере — человек по ссылке их не увидит. Ключи от CRM/Wazzup никуда не сохраняются и работают только пока открыта ваша вкладка.',
    },
  ],
};

export function IntegrationGuideView({
  onOpenBatchCrm,
  onOpenAntiSlip,
}: IntegrationGuideViewProps) {
  const [activeTab, setActiveTab] = useState<GuideTab>('bitrix24');
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});

  const toggleStep = (key: string) => {
    setCompletedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const currentTabMeta = GUIDE_TABS.find((t) => t.id === activeTab) ?? GUIDE_TABS[0];
  const steps = STEPS_BY_TAB[activeTab];
  const doneCount = steps.filter((s) => completedSteps[`${activeTab}_${s.stepNumber}`]).length;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <Plug className="w-3.5 h-3.5" />
              Пошаговая инструкция без программиста
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Как всё подключить за 3–5 минут и начать возвращать деньги
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Выберите, что хотите настроить сейчас, и просто пройдите шаги сверху вниз.
              Отмечайте выполненные пункты галочкой, чтобы не сбиться.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenBatchCrm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Открыть «Базу CRM»
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenAntiSlip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              К Защитнику маржи
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2">
          {GUIDE_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  isActive
                    ? 'border-blue-700 bg-blue-50/60 shadow-2xs'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-bold ${isActive ? 'text-blue-800' : 'text-slate-900'}`}>
                    {tab.label}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap">
                    {tab.time}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">{tab.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            {activeTab === 'excel' ? (
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            ) : activeTab === 'novpn' ? (
              <Globe className="w-5 h-5 text-blue-700" />
            ) : activeTab === 'wazzup' ? (
              <MessageSquare className="w-5 h-5 text-emerald-600" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-blue-700" />
            )}
            <div>
              <h2 className="text-base font-bold text-slate-900">{currentTabMeta.label}</h2>
              <p className="text-xs text-slate-500">{currentTabMeta.subtitle}</p>
            </div>
          </div>

          <div className="text-xs font-semibold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-lg tabular-nums">
            Выполнено шагов: {doneCount} из {steps.length}
          </div>
        </div>

        <div className="space-y-3.5">
          {steps.map((step) => {
            const key = `${activeTab}_${step.stepNumber}`;
            const isDone = Boolean(completedSteps[key]);
            return (
              <div
                key={key}
                onClick={() => toggleStep(key)}
                className={`p-4 sm:p-5 rounded-xl border transition-colors cursor-pointer ${
                  isDone
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div className="pt-0.5 shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <Circle className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                        Шаг {step.stepNumber}
                      </span>
                      <h3
                        className={`text-sm font-bold ${
                          isDone ? 'text-emerald-950 line-through' : 'text-slate-900'
                        }`}
                      >
                        {step.title}
                      </h3>
                    </div>

                    <div className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
                      <span className="text-slate-400 font-medium">Куда нажать: </span>
                      {step.whereToClick}
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {step.whatToDo}
                    </p>

                    {step.tip ? (
                      <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                        <span className="font-semibold">Подсказка: </span>
                        {step.tip}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
          <div className="text-xs text-slate-500">
            Нажмите на любой шаг, чтобы отметить его выполненным.
          </div>
          <button
            type="button"
            onClick={onOpenBatchCrm}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            Перейти в «Базу CRM» и проверить подключение
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
