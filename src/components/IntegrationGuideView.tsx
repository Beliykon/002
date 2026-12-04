import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Circle,
  Database,
  FileSpreadsheet,
  Globe,
  MessageSquare,
  Plug,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { AppView } from './TopBar';

interface IntegrationGuideViewProps {
  onOpenBatchCrm: () => void;
  onOpenAntiSlip: () => void;
  onSelectView?: (view: AppView) => void;
  onOpenBusinessProfile?: () => void;
  initialSection?: 'tabs' | 'setup';
}

type GuideSection = 'tabs' | 'setup';
type GuideTab = 'bitrix24' | 'amocrm' | 'wazzup' | 'excel' | 'novpn';

interface TabGuideCard {
  id: AppView;
  number: string;
  title: string;
  subtitle: string;
  whatItGives: string;
  businessValue: string;
  stepsToDo: string[];
  actionLabel: string;
}

const ALL_TABS_GUIDE: TabGuideCard[] = [
  {
    id: 'workspace',
    number: '01',
    title: 'Реаниматор',
    subtitle: 'Главный экран спасения зависших диалогов',
    whatItGives:
      'Разбор переписки текстом, голосом (диктофон) или по скриншоту чата и КП конкурента. Определяет роль и психотип ЛПР, причину паузы, даёт 3 готовых ответа без давления, живую проверку ваших правок на стоп-слова, прямые кнопки в Telegram/WhatsApp и память клиентов.',
    businessValue:
      'Возвращает застрявших клиентов за 30 секунд без выпрашивания и скидок, подсказывает лучшее время и канал касания.',
    stepsToDo: [
      'Один раз нажмите «Паспорт бизнеса», заполните 5 блоков (или выберите готовый пресет) — при желании скопируйте ссылку с паспортом для партнёра.',
      'Укажите свой средний чек в верхней панели денег.',
      'Вставьте переписку, надиктуйте голосом («Надиктовать») или загрузите «Скрин / КП».',
      'Нажмите «Вернуть клиента в диалог», скопируйте ответ или сразу откройте в TG / WA (при необходимости жмите «Короче»).',
      'Когда клиент ответит — отметьте «Клиент ответил», чтобы система запомнила рабочий сценарий.',
    ],
    actionLabel: 'Открыть «Реаниматор»',
  },
  {
    id: 'antislip',
    number: '02',
    title: 'Анти-слив',
    subtitle: '3 инструмента: Черновик · Защитник маржи · Каскад',
    whatItGives:
      '1) Фильтр черновика до отправки + словарь стоп-слов 2027 («актуально», «вы подумали?»). 2) Калькулятор сжигания прибыли от скидок и 3 ответа без снижения цены (включая обмен на ваши бонусы из паспорта). 3) Серия «День 1 → 4 → 10» со сменой мессенджера без спам-триггеров.',
    businessValue:
      'Защищает чистую прибыль от лишних скидок (часто 10% скидки = −40% прибыли) и бережёт номера WhatsApp/Wazzup от блокировки.',
    stepsToDo: [
      'Перед важным ответом вставьте черновик в «Проверка черновика» и заберите безопасную версию.',
      'Если клиент просит скидку или прислал расчёт конкурента — откройте «Защитник маржи», введите сумму сделки, маржу и % скидки.',
      'Выберите ответ без падения в цене; при удержании сделки нажмите «Удержали скидку» — деньги зачтутся в верхнем табло.',
      'Для «молчунов» соберите серию из 3 касаний в режиме «Каскад 3 касаний».',
    ],
    actionLabel: 'Открыть «Анти-слив»',
  },
  {
    id: 'crm',
    number: '03',
    title: 'База CRM',
    subtitle: 'Массовая реанимация базы + Утренний радар',
    whatItGives:
      'Пакетная генерация живых сообщений сразу на 10–25 зависших сделок — из Excel/CSV, копипастом или напрямую из amoCRM / Битрикс24 с отправкой через Wazzup. Показывает замороженную сумму базы в ₽, прогноз возврата 20% и фильтры срочности (Свежие / Горят / Холодные).',
    businessValue:
      'Превращает забытую базу старых лидов в живые обращения за одно утро без затрат на рекламу и без риска автоспам-бана.',
    stepsToDo: [
      'Быстрый путь: нажмите «Загрузить Excel / CSV» или скопируйте строки таблицы и нажмите «Вставить таблицу».',
      'Путь с CRM: откройте «Подключить CRM / Wazzup», вставьте вебхук Битрикс24 или токен amoCRM и загрузите зависшие сделки.',
      'Отфильтруйте горящие сделки (4–7 дн.) и нажмите «Сгенерировать сообщения».',
      'Укоротите длинные фразы через «Короче», отправьте в Wazzup, скопируйте все готовые ответы кнопкой или скачайте CSV.',
    ],
    actionLabel: 'Открыть «Базу CRM»',
  },
  {
    id: 'simulator',
    number: '04',
    title: 'Тренажер',
    subtitle: 'Живой спарринг «Дожми без дожима» с РОПом',
    whatItGives:
      'Окно мессенджера со сложным клиентом (скептик, молчун, «дорого»), ЭКГ-пульсом сделки, шкалой терпения, разбором РОПа и «скрытыми мыслями клиента» после каждого вашего сообщения + обучение на ваших реальных скриптах и диалогах.',
    businessValue:
      'Безопасно прокачивает менеджеров и стажёров без слива реальных дорогих лидов; показывает, где именно ломается диалог.',
    stepsToDo: [
      'Выберите сценарий слева или нажмите «Обучить на скрипте или беседе», чтобы загрузить свой скрипт/чат.',
      'Пишите клиенту коротко (1–2 живых предложения с простым вопросом «А или Б» в конце).',
      'Смотрите реакцию РОПа и скрытую мысль клиента; если ушли в игнор — нажмите «Откатить ход» и переиграйте.',
    ],
    actionLabel: 'Открыть «Тренажер»',
  },
  {
    id: 'history',
    number: '05',
    title: 'История и аудит',
    subtitle: 'A/B-аналитика в ₽ + Аудит смены менеджеров',
    whatItGives:
      '1) Архив всех разборов, лидер A/B-конверсии в рублях и сводный вердикт РОПа для планёрки. 2) Раздел «Аудит смены отдела» — массовая проверка 3–20 переписок за смену (вставкой или файлом .txt/.csv) с рейтингом сотрудников и расчётом утечки выручки в ₽.',
    businessValue:
      'Собственник за 1 минуту видит в рублях, какой сценарий реально продаёт и кто из менеджеров сливает бюджет.',
    stepsToDo: [
      'В разборах отмечайте спасённых клиентов и сработавший вариант — статистика и деньги посчитаются сами.',
      'Когда накопится 2+ разбора, нажмите «Сформировать вердикт по отделу» перед планёркой.',
      'Откройте подвкладку «Аудит смены отдела», вставьте или загрузите выгрузку чатов менеджеров → «Провести аудит смены» → «Скопировать отчёт».',
    ],
    actionLabel: 'Открыть «История и аудит»',
  },
  {
    id: 'guide',
    number: '06',
    title: 'Подключение и гид',
    subtitle: 'Пошаговые инструкции по CRM, Wazzup и работе в РФ',
    whatItGives:
      'Подробная пошаговая инструкция с галочками прогресса: как за 3–4 минуты подключить Битрикс24, amoCRM и Wazzup, как работать через Excel за 30 секунд и как дать доступ партнёру и команде в РФ без VPN.',
    businessValue:
      'Собственник настраивает систему сам за 3–5 минут без программистов и без риска выдать лишние права доступа.',
    stepsToDo: [
      'Переключитесь выше на «Подключение CRM, Wazzup и без VPN».',
      'Выберите нужную систему (Битрикс24 / amoCRM / Wazzup / Excel) и идите по шагам 1 → 4.',
      'Если настраиваете доступ команде в РФ без VPN — откройте памятку «Работа в РФ без VPN».',
    ],
    actionLabel: 'Перейти к шагам подключения',
  },
];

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
      whatToDo:
        'Нажмите квадратную кнопку «Входящий вебхук». Если пункта «Разработчикам» не видно, попросите администратора портала открыть его на 2 минуты.',
    },
    {
      stepNumber: 2,
      title: 'Дайте доступ только к сделкам (CRM)',
      whereToClick: 'Блок «Настройка прав» внизу открывшегося окна',
      whatToDo:
        'Нажмите «+ Выбрать», отметьте галочкой только «CRM (crm)» и нажмите зелёную кнопку «Сохранить» в самом низу.',
      tip: 'Лишние права (почта, задачи, диск) отмечать не нужно — для работы радара хватает одного пункта CRM.',
    },
    {
      stepNumber: 3,
      title: 'Скопируйте длинную ссылку вебхука',
      whereToClick: 'Верхнее поле «Вебхук для вызова rest api» (оно появляется сразу после сохранения)',
      whatToDo:
        'Нажмите «Копировать». Ссылка выглядит примерно так: https://vasha-kompaniya.bitrix24.ru/rest/1/abc123xyz/',
    },
    {
      stepNumber: 4,
      title: 'Вставьте ссылку в «Базу CRM» и нажмите «Загрузить зависших»',
      whereToClick: 'Вкладка «База CRM» вверху экрана → кнопка «Подключить CRM / Wazzup»',
      whatToDo:
        'Выберите «Битрикс24», вставьте скопированную ссылку в поле «Ссылка вебхука», выберите, сколько дней сделка молчит (например, 3 дня), и нажмите «Загрузить сделки». Готово!',
      tip: 'Ссылка хранится только пока открыта вкладка браузера — другие люди её не увидят.',
    },
  ],
  amocrm: [
    {
      stepNumber: 1,
      title: 'Откройте интеграции в вашей amoCRM',
      whereToClick: 'Левое меню amoCRM → Настройки → Интеграции (или «амоМаркет»)',
      whatToDo:
        'В правом верхнем углу нажмите кнопку «+ Создать интеграцию» и выберите «Внешняя интеграция».',
    },
    {
      stepNumber: 2,
      title: 'Заполните 2 обязательных поля и включите доступ',
      whereToClick: 'Окно создания интеграции',
      whatToDo:
        'Поставьте галочку «Предоставить доступ: Всем», в поле «Название» напишите «Реаниматор», в поле «Ссылка для перенаправления» вставьте адрес вашего сайта (например, https://ваш-домен.ru) и нажмите «Сохранить».',
    },
    {
      stepNumber: 3,
      title: 'Скопируйте «Долгосрочный токен» и адрес вашей amoCRM',
      whereToClick: 'Откройте вкладку «Ключи и доступы» внутри созданной интеграции',
      whatToDo:
        'Нажмите кнопку «Сгенерировать долгосрочный токен» (срок можно выбрать 1 год) и скопируйте длинный набор символов. Также запомните ваш поддомен — то, что стоит до .amocrm.ru (например, rogaikopyta).',
      tip: 'Обычный «Секретный ключ» не подходит — нужен именно «Долгосрочный токен», он сразу готов к работе без программиста.',
    },
    {
      stepNumber: 4,
      title: 'Вставьте данные в «Базу CRM»',
      whereToClick: 'Вкладка «База CRM» → кнопка «Подключить CRM / Wazzup»',
      whatToDo:
        'Выберите «amoCRM», введите поддомен (без https:// и без .amocrm.ru), вставьте токен и нажмите «Загрузить сделки». Зависшие сделки сразу появятся в таблице.',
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
      whatToDo:
        '1) Скопируйте API-ключ. 2) Рядом с вашим рабочим WhatsApp, Telegram или MAX скопируйте его ID канала (длинная строка вида a1b2c3d4-...).',
      tip: 'Если у вас несколько номеров, выберите тот, с которого обычно общаются менеджеры, чтобы клиент узнал переписку.',
    },
    {
      stepNumber: 3,
      title: 'Вставьте ключ и проверьте отправку без спама',
      whereToClick: 'Вкладка «База CRM» → «Подключить CRM / Wazzup» → блок «Отправка через Wazzup»',
      whatToDo:
        'Вставьте API-ключ и ID канала. После того как ИИ сгенерирует сообщения в таблице, у каждой строки с номером телефона появится кнопка «Отправить в Wazzup» — вы сами решаете, кому и когда отправить.',
      tip: 'Автоматических массовых рассылок здесь специально нет: отправка идёт по одной кнопке человеком, поэтому номер не банят.',
    },
  ],
  excel: [
    {
      stepNumber: 1,
      title: 'Выгрузите зависших клиентов из CRM или откройте свою таблицу',
      whereToClick: 'Список сделок в amoCRM / Битрикс24 / Excel / Google Таблицах',
      whatToDo:
        'Нужно 2–5 простых колонок: Имя клиента, Канал (WhatsApp/TG/MAX), Этап, Сколько дней молчит, О чём общались (или сумма/товар).',
    },
    {
      stepNumber: 2,
      title: 'Либо загрузите файл, либо просто скопируйте мышкой',
      whereToClick: 'Вкладка «База CRM» → «Загрузить Excel / CSV» или «Вставить таблицу»',
      whatToDo:
        'Вариант А: нажмите «Загрузить Excel / CSV» и выберите файл .xlsx / .xls / .csv. Вариант Б: выделите нужные строки прямо в Excel/Google Таблице, нажмите Ctrl+C, здесь нажмите «Вставить таблицу» и Ctrl+V.',
    },
    {
      stepNumber: 3,
      title: 'Сгенерируйте ответы и сделайте их короче в 1 клик',
      whereToClick: 'Зелёная кнопка «Сгенерировать сообщения» → в строках кнопки «Короче» и «Копировать»',
      whatToDo:
        'Нажмите «Сгенерировать» — получите живой заход под каждого клиента. Если текст длинноват, жмите «Короче» и копируйте прямо в мессенджер или скачайте готовую таблицу обратно в Excel.',
    },
  ],
  novpn: [
    {
      stepNumber: 1,
      title: 'Почему тестовая ссылка из конструктора требует VPN',
      whereToClick: 'Адрес вида *.run.app',
      whatToDo:
        'Облачные тестовые адреса Google в России часто открываются только с VPN. Сам ваш проект легко переносится на обычный российский или европейский хостинг с вашим доменом.',
    },
    {
      stepNumber: 2,
      title: 'Режим 1: показать партнёру интерфейс прямо на GitHub (без VPN)',
      whereToClick: 'Адрес вида ваш-ник.github.io/название/',
      whatToDo:
        'Выгрузите проект в GitHub — сайт откроется у любого человека в РФ без VPN. На нём сразу будут работать разбор чатов, «Анти-слив», «Защитник маржи», «Каскад 3 касаний», аудит смены, Excel-таблицы и базовый тренажёр.',
      tip: 'Без подключённого сервера на GitHub работает встроенный локальный алгоритм (без распознавания скриншотов, голосового ввода и прямого подключения к CRM).',
    },
    {
      stepNumber: 3,
      title: 'Режим 2: полноценный ИИ для всей команды в РФ без VPN',
      whereToClick: 'Любой недорогой зарубежный сервер (Европа, ~400 ₽/мес) + ваш домен',
      whatToDo:
        'На сервер ставится готовый бэкенд проекта одной командой запуска и вписывается ваш ключ нейросети. Сотрудники и партнёр заходят на ваш обычный домен без VPN — сервер сам ходит в нейросеть и в CRM.',
    },
    {
      stepNumber: 4,
      title: 'Безопасность ваших данных',
      whereToClick: 'Проверка перед передачей ссылки',
      whatToDo:
        'Ваши скрипты, паспорт бизнеса, история разборов и память клиентов хранятся только в вашем браузере — человек по ссылке их не увидит. Ключи от CRM/Wazzup никуда не сохраняются и работают только пока открыта ваша вкладка.',
    },
  ],
};

function getTabIcon(id: AppView) {
  switch (id) {
    case 'workspace':
      return <Sparkles className="w-4 h-4 text-emerald-600" />;
    case 'antislip':
      return <ShieldAlert className="w-4 h-4 text-amber-600" />;
    case 'crm':
      return <Database className="w-4 h-4 text-blue-700" />;
    case 'simulator':
      return <Swords className="w-4 h-4 text-slate-800" />;
    case 'history':
      return <BarChart3 className="w-4 h-4 text-emerald-700" />;
    case 'guide':
      return <Plug className="w-4 h-4 text-blue-700" />;
  }
}

export function IntegrationGuideView({
  onOpenBatchCrm,
  onOpenAntiSlip,
  onSelectView,
  onOpenBusinessProfile,
  initialSection = 'tabs',
}: IntegrationGuideViewProps) {
  const [section, setSection] = useState<GuideSection>(initialSection);
  const [activeTab, setActiveTab] = useState<GuideTab>('bitrix24');
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const toggleStep = (key: string) => {
    setCompletedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const currentTabMeta = GUIDE_TABS.find((t) => t.id === activeTab) ?? GUIDE_TABS[0];
  const steps = STEPS_BY_TAB[activeTab];
  const doneCount = steps.filter((s) => completedSteps[`${activeTab}_${s.stepNumber}`]).length;

  const navigateTo = (view: AppView) => {
    if (view === 'guide') {
      setSection('setup');
      return;
    }
    if (onSelectView) {
      onSelectView(view);
      return;
    }
    if (view === 'crm') onOpenBatchCrm();
    if (view === 'antislip') onOpenAntiSlip();
  };

  return (
    <div className="space-y-6">
      {/* Переключатель 2 разделов: Обзор всех вкладок vs Подключение CRM */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 shadow-2xs grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setSection('tabs')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            section === 'tabs' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          Гид по каждой вкладке (что даёт и что делать)
        </button>

        <button
          type="button"
          onClick={() => setSection('setup')}
          className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
            section === 'setup' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Plug className="w-4 h-4" />
          Подключение CRM, Wazzup, Excel и без VPN
        </button>
      </div>

      {section === 'tabs' ? (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                Как работает каждая вкладка — ценность и пошаговые действия
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Короткая карта для собственника, партнёра и менеджера: зачем нужен каждый раздел, сколько денег или времени он экономит и какие кнопки нажимать.
              </p>
            </div>
            {onOpenBusinessProfile ? (
              <button
                type="button"
                onClick={onOpenBusinessProfile}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Briefcase className="w-4 h-4" />
                Шаг 0: Настроить паспорт бизнеса (5 блоков)
              </button>
            ) : null}
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {ALL_TABS_GUIDE.map((card) => (
              <article
                key={card.id}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-2xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                        {getTabIcon(card.id)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-slate-400">
                            {card.number}
                          </span>
                          <h2 className="text-base font-bold text-slate-900">{card.title}</h2>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{card.subtitle}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateTo(card.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {card.actionLabel}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-2.5 text-xs sm:text-sm leading-relaxed">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                      <span className="font-bold text-slate-900">Что даёт: </span>
                      <span className="text-slate-700">{card.whatItGives}</span>
                    </div>

                    <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200/80">
                      <span className="font-bold text-emerald-950">Какая ценность: </span>
                      <span className="text-emerald-900">{card.businessValue}</span>
                    </div>

                    <div className="pt-1 space-y-1.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Что надо делать:
                      </div>
                      <ol className="space-y-1.5 text-slate-800 list-decimal pl-4">
                        {card.stepsToDo.map((step, i) => (
                          <li key={i} className="leading-relaxed">
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
