import { detectStopPhrases } from '../data/presets';
import { SIMULATOR_SCENARIOS } from '../data/simulatorPlaybooks';
import type {
  AnalysisResult,
  AnalyzeRequest,
  BatchReanimateRequest,
  BusinessProfile,
  CascadeRequest,
  CascadeResponse,
  ChanceLevel,
  ChannelSwitchPlan,
  ClientProfile,
  ClientReconRequest,
  ClientReconResult,
  CrmSystem,
  DraftCheckRequest,
  DraftCheckResult,
  LearnedKnowledgeSummary,
  LearnedMaterialItem,
  LearnMaterialRequest,
  LearnMaterialResponse,
  ManagerAuditRow,
  MarginDefendRequest,
  MarginDefendResponse,
  MessengerChannel,
  ObjectionReplyRequest,
  ShiftAuditRequest,
  ShiftAuditResult,
  ShortenRequest,
  ShortenResponse,
  SimulatorMessage,
  SimulatorScenarioConfig,
  SimulatorTurnRequest,
  SimulatorTurnResponse,
  TeamSummaryRequest,
  TeamSummaryResult,
} from '../types/reanimator';

function stripTimestamp(line: string): string {
  return line
    .replace(/^(?:\[[^\]]+\]\s*|\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?(?:,?\s+\d{1,2}:\d{2}(?::\d{2})?)?\s*[-—]?\s*)/, '')
    .trim();
}

function stripLabelPrefix(text: string): string {
  return text
    .replace(
      /^(?:главное\s+отличие|ключевое\s+отличие|отличие|преимущество|оффер|ответ|аргумент|при[её]м|решение|правило|скрипт)\s*[:\-—]\s*/i,
      ''
    )
    .trim();
}

function truncateAtWord(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  const slice = trimmed.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.45) ? slice.slice(0, lastSpace) : slice;
  return cut.replace(/[\s,;:\-—.(]+$/, '').trim();
}

function toDativeTopic(raw?: string): string {
  if (!raw) return 'проекту';
  const lower = raw.toLowerCase();
  if (lower.startsWith('смет')) return 'смете';
  if (lower === 'кп') return 'КП';
  if (lower.startsWith('расч')) return 'расчёту';
  if (lower.startsWith('ангар')) return 'ангару';
  if (lower.startsWith('проект')) return 'проекту';
  if (lower.startsWith('объект')) return 'объекту';
  if (lower.startsWith('заявк')) return 'заявке';
  if (lower.startsWith('договор')) return 'договору';
  return lower;
}

function extractClientName(text: string): string | null {
  const labeledMatch = text.match(/Клиент\s*\(([^,)\n]{2,24})/i);
  if (labeledMatch?.[1]) {
    const candidate = labeledMatch[1].trim().split(/\s+/)[0];
    if (candidate.length >= 2) return candidate;
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const cleanLine = stripTimestamp(rawLine);
    const speakerMatch = cleanLine.match(/^([А-ЯЁ][а-яё]{2,18})\s*:\s*\S+/);
    if (speakerMatch?.[1]) {
      const candidate = speakerMatch[1].trim();
      if (
        ![
          'Менеджер',
          'Оператор',
          'Продавец',
          'Роп',
          'РОП',
          'Бот',
          'Администратор',
          'Система',
          'Клиент',
          'Покупатель',
          'Заказчик',
          'Лид',
          'Ответ',
          'Оффер',
          'Скрипт',
          'Правило',
          'Нельзя',
          'Запрещено',
        ].includes(candidate)
      ) {
        return candidate;
      }
    }
  }

  const greetingMatch = text.match(
    /(?:Здравствуйте|Добрый\s+день|Привет|Коллеги)[,!\s]+([А-ЯЁ][а-яё]{2,18})/
  );
  if (greetingMatch?.[1]) {
    const candidate = greetingMatch[1].trim();
    if (!['Подскажите', 'Отправляю', 'Мы', 'Понял', 'Поняла', 'Хорошо'].includes(candidate)) {
      return candidate;
    }
  }

  return null;
}

function channelName(channel?: MessengerChannel): string {
  if (channel === 'telegram') return 'Telegram';
  if (channel === 'max') return 'MAX';
  return 'Wazzup';
}

function crmName(crm?: CrmSystem): string {
  return crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM';
}

function withName(name: string | null, sentence: string): string {
  return name
    ? `${name}, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}`
    : `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}`;
}

export function runLocalAnalyze(req: AnalyzeRequest): AnalysisResult {
  const text = req.chatText.trim();
  const lower = text.toLowerCase();
  const name = extractClientName(text);
  const stopMatches = detectStopPhrases(text);
  const advantage = req.companyAdvantage?.trim();
  const hasPrice =
    /\d+(?:[.,]\d+)?\s*(?:000|к\b|₽|руб|тыс|млн|млрд)/i.test(text) ||
    lower.includes('прайс') ||
    lower.includes('стоим');
  const hasKp = lower.includes('кп') || lower.includes('предложен') || lower.includes('смет') || lower.includes('презентац');
  const hasThink = lower.includes('подума') || lower.includes('передал') || lower.includes('финдир') || lower.includes('руковод');
  const hasCompetitor = /(?:дешев|конкурент|други|местн|гаражн)/i.test(lower);

  let verdict = `Менеджер потерял инициативу в ${channelName(req.channel)}: после ответа клиент ушёл в паузу, так как не получил лёгкого следующего шага.`;
  if (stopMatches.length > 0) {
    verdict = `Сделка застряла из-за стоп-фраз (${stopMatches.map((s) => s.phrase).join(', ')}): клиент почувствовал шаблонный пинг из ${crmName(req.crm)} и замолчал.`;
  } else if (hasCompetitor && hasPrice) {
    verdict = `Клиент сравнивает с более дешёвым предложением, потому что в переписке не показали скрытые риски экономии и не предложили безопасную проверку.`;
  } else if (hasKp && hasThink) {
    verdict = `Типичный слив после отправки сметы/КП: менеджер переложил решение на клиента без понятного критерия выбора.`;
  } else if (hasPrice) {
    verdict = `Цена названа в лоб без фиксации ценности и вилки вариантов — клиент взял паузу «подумать» и ушёл сравнивать.`;
  } else if (hasCompetitor) {
    verdict = `Клиент сравнивает по цене, потому что в переписке не была показана разница в результате и рисках.`;
  }

  let chanceLevel: ChanceLevel = 'Средний';
  let chanceNote = 'Диалог можно оживить 1 точным заходом без давления.';
  if (req.silenceBucket === '1-2 дня' && stopMatches.length === 0) {
    chanceLevel = 'Высокий';
    chanceNote = 'Пауза свежая, контекст ещё в фокусе клиента.';
  } else if (req.silenceBucket === 'Более недели' && stopMatches.length > 0) {
    chanceLevel = 'Низкий';
    chanceNote = 'Долгая тишина и стоп-фразы, сработает мягкое закрытие.';
  } else if (req.silenceBucket === 'Более недели') {
    chanceLevel = 'Средний';
    chanceNote = 'Нужна смена угла общения или снятие напряжения.';
  }

  const rawLearnedPhrase = req.learnedContext?.winningPhrases?.[0]?.trim() ?? '';
  const learnedPhrase = stripLabelPrefix(rawLearnedPhrase).replace(/[.!?]+$/, '');
  const learnedFact = stripLabelPrefix(req.learnedContext?.keyFacts?.[0]?.trim() ?? '').replace(/[.!?]+$/, '');
  const bp = req.businessProfile;
  const bpCase = bp?.casesWithNumbers?.trim() ? truncateAtWord(bp.casesWithNumbers.trim(), 95) : '';
  const bpAdvantage = bp?.competitorAdvantages?.trim()
    ? truncateAtWord(bp.competitorAdvantages.trim(), 95)
    : '';
  const bpBarter = bp?.barterBonuses?.trim() ? truncateAtWord(bp.barterBonuses.trim(), 90) : '';

  const effectiveAdvantage = stripLabelPrefix(
    advantage || bpCase || bpAdvantage || learnedPhrase
  ).replace(/[.!?]+$/, '');
  const isAgencyOrCrmDomain = /(crm|амо|битрикс|маркетинг|трафик|реклам|лид|агентств|saas)/i.test(text);

  const reconHook = req.clientRecon?.personalizationHooks?.[0]?.trim()
    ? truncateAtWord(req.clientRecon.personalizationHooks[0].trim(), 95)
    : '';
  const combinedAdvantage = [reconHook, effectiveAdvantage].filter(Boolean).join('. ');

  const s1 = combinedAdvantage
    ? withName(
        name,
        hasCompetitor
          ? `согласен, разница в цифрах заметная — в дешёвых расчётах часто экономят на скрытых пунктах. ${combinedAdvantage.charAt(0).toUpperCase()}${combinedAdvantage.slice(1)}. Подскажите, ближе сейчас сравнить две сметы по пунктам или зафиксировать этап на пробу?`
          : `чтобы не грузить лишними деталями: ${combinedAdvantage.charAt(0).toLowerCase()}${combinedAdvantage.slice(1)}. Подскажите, сейчас важнее уточнить сроки старта или разобрать расчёт по пунктам?`
      )
    : req.segment === 'b2b'
      ? withName(
          name,
          hasCompetitor
            ? `согласен, переплачивать вслепую смысла нет — обычно разница в цене кроется в материалах или скрытых допработах. Можем за 10 минут сверить вашу смету с тем расчётом, чтобы вы видели объективную картину — посмотреть вместе или пока прислать короткий чек-лист проверки?`
            : isAgencyOrCrmDomain
              ? `на прошлой неделе похожая команда в ${crmName(req.crm)} запустилась без долгой раскачки и уже в первый месяц увидела возврат вложений. Подскажите, сейчас важнее ускорить запуск или сначала сжать стартовый бюджет?`
              : `чтобы вы не тратили время на разбор цифр в одиночку: можем разбить задачу на понятный первый этап с фиксацией сроков и бюджета без скрытых доплат. Сейчас важнее уложиться в конкретный срок или оптимизировать бюджет?`
        )
      : withName(
          name,
          `подготовил короткую подсказку по вашей задаче, чтобы проще сориентироваться без лишних созвонов. Вам ближе базовый вариант под ключ или поэтапный запуск?`
        );

  const cleanLearnedFact = truncateAtWord(
    learnedFact.replace(/\s*\(([^)]+)\)/g, ' — $1').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim(),
    70
  )
    .replace(/[.!?·]+$/, '')
    .trim();
  const factHint = cleanLearnedFact ? ` (опора на ваши условия: ${cleanLearnedFact})` : '';
  const barterSnippet = bpBarter ? ` Без скидок, но можем включить: ${bpBarter.charAt(0).toLowerCase()}${bpBarter.slice(1)}.` : '';
  const s2 =
    req.segment === 'b2b'
      ? withName(
          name,
          `понимаю, что в операционке не до длинных переговоров. Если полный объём пока под вопросом, можем вынести старт в небольшой первый шаг${factHint}.${barterSnippet} Прислать расчёт в 3 строчках?`
        )
      : withName(
          name,
          `не хочется отвлекать лишними сообщениями. Если удобнее, подберу 2 спокойных варианта по бюджету и срокам без обязательств.${barterSnippet} Сориентировать по датам на этой неделе или ближе к следующей?`
        );

  const s3 =
    req.segment === 'b2b'
      ? withName(
          name,
          `чтобы не держать открытую задачу в ${crmName(req.crm)} и не шуметь в ${channelName(req.channel)}: если вопрос поставили на паузу, просто напишите «пауза» — я закрою обращение и вернусь, когда скажете.`
        )
      : withName(
          name,
          `вижу, что сейчас задача, возможно, ушла из приоритета. Чтобы не отвлекать сообщениями — снимаю бронь/запрос, или всё-таки подсказать свободное окно на ближайшие дни?`
        );

  const followUpMessage = withName(
    name,
    `короткий ориентир, чтобы не засорять чат: 1 — задача на паузе до следующего месяца, 2 — пока ещё в планах и нужен короткий расчёт.`
  );

  const ropTip =
    stopMatches.length > 0
      ? `Убрать из переписки шаблоны вроде ${stopMatches[0].phrase} и заканчивать каждое сообщение выбором из 2 вариантов.`
      : hasPrice
        ? `Перед тем как называть цену в ${channelName(req.channel)}, показывать за счёт чего формируется смета и давать вилку из 2 вариантов.`
        : learnedPhrase
          ? `Фиксировать в конце сообщения лёгкий выбор «А или Б» и чаще опираться на проверенный ход команды: «${learnedPhrase.slice(0, 65)}».`
          : `Фиксировать в конце сообщения лёгкий вопрос на 5 секунд («А или Б»), чтобы клиент не уходил в «подумаю».`;

  const isPurchaser = /(снабж|закуп|тендер|передам\s+директору|бухгалтер|коммерческ)/i.test(lower);
  const isOwner = /(собственник|директор|цех|мой\s+бизнес|свой\s+склад|мои\s+менедж)/i.test(lower);
  const clientProfile: ClientProfile = {
    lprRole:
      req.segment === 'b2c'
        ? 'Частный покупатель (сам принимает решение)'
        : isPurchaser
          ? 'Снабженец / представитель — отбирает по цене'
          : isOwner
            ? 'Собственник / ЛПР — считает риски и сроки'
            : 'Руководитель / ЛПР (окончательное слово за ним)',
    psychotype: hasCompetitor
      ? 'Скептик-прагматик (ищет скрытые доплаты и цифры)'
      : hasThink
        ? 'Осторожный (боится ошибиться и переплатить)'
        : hasPrice
          ? 'Аналитик (сравнивает ценность и бюджет)'
          : 'Занятой практик (не читает длинные тексты)',
    decisionTrigger: hasCompetitor
      ? 'Построчная проверка чужого расчёта + прозрачная гарантия'
      : 'Короткий первый шаг без риска и жёстких обязательств',
  };

  const altChannel =
    req.channel === 'telegram'
      ? 'MAX или звонок на 30 сек'
      : req.channel === 'max'
        ? 'Telegram или звонок на 30 сек'
        : 'Telegram / MAX + короткое голосовое';
  const bestTimeWindow =
    req.segment === 'b2b'
      ? 'Вт / Чт, 10:15–11:45 или 15:30–17:00'
      : 'Будни 12:30–14:00 или 18:15–19:45';
  const channelSwitchPlan: ChannelSwitchPlan = {
    bestTimeWindow,
    altChannel,
    fallbackMessage: withName(
      name,
      `коллега, чтобы не теряться в рабочем потоке, перекинул вам 2 цифры по расчёту сюда — глянете за минуту или пока ставим на паузу?`
    ),
  };

  const mlnMatch = text.match(/(\d+(?:[.,]\d+)?)\s*млн/i);
  const tysMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:тыс(?:\.|яч)?|к\b)/i);
  const rawRubMatch = text.match(/(\d[\d\s]{3,9})\s*(?:₽|руб)/i);
  let extractedDealBudgetRub: number | undefined;
  if (mlnMatch?.[1]) {
    extractedDealBudgetRub = Math.round(Number(mlnMatch[1].replace(',', '.')) * 1_000_000);
  } else if (rawRubMatch?.[1]) {
    const parsedNum = Number(rawRubMatch[1].replace(/\s+/g, ''));
    if (Number.isFinite(parsedNum) && parsedNum >= 1000) extractedDealBudgetRub = parsedNum;
  } else if (tysMatch?.[1]) {
    extractedDealBudgetRub = Math.round(Number(tysMatch[1].replace(',', '.')) * 1000);
  }

  let managerMistakeQuote: string | undefined;
  if (stopMatches.length > 0) {
    managerMistakeQuote = `Использована стоп-фраза ${stopMatches[0].phrase}`;
  } else {
    const barePriceLine = text
      .split(/\r?\n/)
      .find((line) => /^(?:менеджер|продавец|вы|я)\s*[:\-]/i.test(line.trim()) && /\d/.test(line));
    if (barePriceLine) {
      managerMistakeQuote = truncateAtWord(barePriceLine.trim(), 95);
    }
  }

  const recommendedScenarioId =
    req.silenceBucket === 'Более недели' || stopMatches.length > 0
      ? 'eco_close'
      : hasThink || !hasCompetitor
        ? 'tension_release'
        : 'expert_value';
  const recommendedReason =
    recommendedScenarioId === 'eco_close'
      ? 'При долгой паузе лучше всего возвращает мягкое снятие вопроса без давления.'
      : recommendedScenarioId === 'tension_release'
        ? 'Клиент в сомнениях — безопасный первый шаг снимет барьер быстрее прайса.'
        : 'Против цены конкурента сработает отстройка через скрытые риски и кейс.';

  return {
    diagnosis: {
      verdict,
      chanceLevel,
      chanceNote,
      recommendedScenarioId,
      recommendedReason,
      managerMistakeQuote,
      extractedDealBudgetRub,
    },
    clientProfile,
    channelSwitchPlan,
    scenarios: [
      {
        id: 'expert_value',
        variantNumber: 1,
        title: 'Мягкий заход через пользу',
        subtitle: 'Экспертный',
        message: s1,
      },
      {
        id: 'tension_release',
        variantNumber: 2,
        title: 'Снятие напряжения',
        subtitle: 'Пересборка',
        message: s2,
      },
      {
        id: 'eco_close',
        variantNumber: 3,
        title: 'Экологичное закрытие',
        subtitle: 'Триггер потери',
        message: s3,
      },
    ],
    followUpMessage,
    ropTip,
  };
}

export function runLocalObjection(req: ObjectionReplyRequest): { reply: string; rationale: string } {
  const name = extractClientName(req.chatText);
  const bp = req.businessProfile;
  const rawAdvantage =
    req.companyAdvantage?.trim() ||
    bp?.competitorAdvantages?.trim() ||
    bp?.casesWithNumbers?.trim() ||
    req.learnedContext?.winningPhrases?.[0]?.trim() ||
    '';
  const advantage = truncateAtWord(stripLabelPrefix(rawAdvantage).replace(/[.!?]+$/, '').trim(), 95);
  const barter = bp?.barterBonuses?.trim()
    ? truncateAtWord(stripLabelPrefix(bp.barterBonuses.trim()).replace(/[.!?]+$/, ''), 85)
    : '';
  const isB2b = req.segment === 'b2b';

  switch (req.objection) {
    case 'expensive':
      return {
        reply: withName(
          name,
          isB2b
            ? `согласен, сумма ощутимая, поэтому не предлагаю сразу идти в полный объём.${advantage ? ` Можно опираться на наш главный принцип: ${advantage.charAt(0).toLowerCase()}${advantage.slice(1)}.` : ''}${barter ? ` Вместо скидки можем включить: ${barter.charAt(0).toLowerCase()}${barter.slice(1)}.` : ''} Какой потолок по бюджету на первый этап был бы комфортным, чтобы я пересобрал смету без потери результата?`
            : `понимаю, бюджет важен.${advantage ? ` У нас как раз есть вариант: ${advantage.charAt(0).toLowerCase()}${advantage.slice(1)}.` : ''}${barter ? ` Без потери качества можем добавить бонусом: ${barter.charAt(0).toLowerCase()}${barter.slice(1)}.` : ''} Если разбить задачу на базовый минимум без допов, уложимся заметно мягче — прислать такой расчёт?`
        ),
        rationale: 'Не спорим с ценой, убираем давление и переводим разговор в удобный первый шаг, неденежный бонус или бюджетную рамку.',
      };
    case 'think':
      return {
        reply: withName(
          name,
          `конечно, решение лучше принимать спокойно. Чтобы вам проще было взвесить, какой момент сейчас вызывает больше всего сомнений — сроки, цена или формат запуска?`
        ),
        rationale: 'Снимаем напряжение и помогаем клиенту назвать реальный барьер вместо вежливого ухода в тишину.',
      };
    case 'not_relevant':
      return {
        reply: withName(
          name,
          `спасибо, что честно сказали — не буду перегружать чат. Если ситуация изменится позже, к какому месяцу ориентировочно вернётся задача, или закрываем диалог совсем?`
        ),
        rationale: 'Уважаем отказ без слова «актуально» и либо получаем дату возврата в CRM, либо чисто закрываем сделку.',
      };
    case 'competitor':
      return {
        reply: withName(
          name,
          `отлично, что есть с кем сравнить — так проще видеть реальную картину.${advantage ? ` Если пригодится второе мнение с учётом нашего подхода (${advantage}), могу за 3 минуты разобрать вашу смету по пунктам.` : ' Если захотите проверить, где в чужом расчёте могут вылезти доплаты по ходу работы, пришлите цифры — разберу по делу без уговоров.'}`
        ),
        rationale: 'Позиция равного эксперта без обесценивания конкурента — вызывает доверие и открывает окно для второго касания.',
      };
  }
}

export function runLocalCheckDraft(req: DraftCheckRequest): DraftCheckResult {
  const draft = req.draftText.trim();
  const lower = draft.toLowerCase();
  const stopMatches = detectStopPhrases(draft);
  const issues: string[] = [];
  const bp = req.businessProfile;

  for (const rule of stopMatches) {
    issues.push(`Стоп-фраза ${rule.phrase}: ${rule.whyItFails}`);
  }
  if (/актуальн/i.test(draft) && !stopMatches.some((s) => s.id === 'actual')) {
    issues.push('Слово «актуально» воспринимается как шаблонный пинг из CRM и снижает отклик.');
  }
  if (/в\s+рамках|осуществ|данное\s+кп|ознаком|подскажите\s+пожалуйста/i.test(lower)) {
    issues.push('Канцеляризмы делают сообщение сухим — в мессенджере лучше звучит разговорная речь.');
  }
  if (draft.length > 220) {
    issues.push('Слишком длинный текст для экрана телефона: клиент пролистает, не дочитав.');
  }
  if (!draft.includes('?')) {
    issues.push('Нет лёгкого вопроса в конце — клиенту непонятно, что ответить за 5 секунд.');
  }
  if (/(срочно|только сегодня|остались вопросы|жду ответ|когда оплат)/i.test(lower)) {
    issues.push('Ощущается давление и дожим — в 2027 году это сразу отправляет диалог в игнор.');
  }
  if (bp?.maxDiscountPercent !== undefined) {
    const discountMatch = lower.match(/скидк\w*\s*(\d+)\s*%/);
    const offered = discountMatch?.[1] ? Number(discountMatch[1]) : 0;
    if (offered > bp.maxDiscountPercent) {
      issues.push(
        `Скидка ${offered}% превышает лимит компании (${bp.maxDiscountPercent}%). Замените её на бонус: ${bp.barterBonuses || 'поэтапную оплату или сервис'}.`
      );
    }
  }
  if (bp?.nicheTermsAndBans?.trim()) {
    const bannedTokens = bp.nicheTermsAndBans
      .split(/[,;\n]+/)
      .map((s) => s.replace(/^(?:нельзя|запрещено|без|стоп)\s+/i, '').replace(/[«»"]/g, '').trim().toLowerCase())
      .filter((s) => s.length >= 4 && !/(нельзя|обеща|гарант|скидк)/i.test(s));
    for (const token of bannedTokens.slice(0, 5)) {
      if (lower.includes(token)) {
        issues.push(`Нарушение стандарта компании из паспорта бизнеса («${token}»).`);
      }
    }
  }
  for (const anti of req.learnedContext?.antiPatterns ?? []) {
    const cleanAnti = anti.replace(/[«»"]/g, '').trim().toLowerCase();
    if (cleanAnti.length >= 4 && lower.includes(cleanAnti)) {
      issues.push(`Антипаттерн из вашей базы знаний («${anti}»): ранее на таких формулировках клиенты срывались.`);
    }
  }

  const riskLevel: DraftCheckResult['riskLevel'] =
    stopMatches.length > 0 || issues.length >= 3
      ? 'Высокий'
      : issues.length >= 1
        ? 'Средний'
        : 'Низкий';

  const name = extractClientName(draft) || extractClientName(req.contextText ?? '');
  const rawLearnedPhrase =
    req.learnedContext?.winningPhrases?.[0]?.trim() ||
    bp?.competitorAdvantages?.trim() ||
    bp?.casesWithNumbers?.trim() ||
    '';
  const learnedPhrase = truncateAtWord(stripLabelPrefix(rawLearnedPhrase).replace(/[.!?]+$/, ''), 95);
  const topicMatch = (draft + ' ' + (req.contextText ?? '')).match(
    /(смет[еуа]?|кп|расч[её]т\w*|ангар\w*|проект\w*|объект\w*|заявк\w*|договор\w*)/i
  );
  const topicWord = toDativeTopic(topicMatch?.[1]);

  const rewrittenMessage = learnedPhrase
    ? withName(
        name,
        `не хочу отвлекать дежурными вопросами по ${topicWord}. ${learnedPhrase.charAt(0).toUpperCase()}${learnedPhrase.slice(1)} — удобнее проверить такой вариант на этой неделе или пока ставим задачу на паузу?`
      )
    : req.segment === 'b2b'
      ? withName(
          name,
          `не хочу отвлекать лишними пингами по ${topicWord}. Подскажите в двух словах: сейчас важнее пересмотреть бюджет по этапам или пока ставим вопрос на паузу?`
        )
      : withName(
          name,
          `не хочу перегружать сообщениями. Подскажите в двух словах: вам сейчас ближе базовый вариант или оставляем паузу до следующего месяца?`
        );

  const verdict =
    riskLevel === 'Высокий'
      ? 'Высокий риск игнора: черновик звучит как шаблонный дожим и содержит триггеры отторжения.'
      : riskLevel === 'Средний'
        ? 'Средний риск: мысль рабочая, но формулировку лучше сократить и завершить лёгким выбором.'
        : 'Черновик звучит живо и корректно — можно отправлять или слегка укоротить для мессенджера.';

  return {
    riskLevel,
    verdict,
    issues:
      issues.length > 0
        ? issues
        : ['Критичных стоп-слов не найдено, сообщение читается спокойно и по делу.'],
    rewrittenMessage,
  };
}

function extractLeadGreetingName(leadName: string): string | null {
  const firstToken = leadName.split(/[\s(«"]+/).filter(Boolean)[0]?.trim() ?? '';
  if (!firstToken || firstToken.length < 2) return null;
  if (/^(?:ООО|ИП|ОАО|ЗАО|ПАО|АО|ГК|ТД|ТК|НПО|ЧОП|СРО|ФГУП|МУП)$/i.test(firstToken)) {
    return null;
  }
  return firstToken;
}

export function runLocalShorten(req: ShortenRequest): ShortenResponse {
  const raw = req.text.replace(/\s+/g, ' ').trim();
  if (raw.length <= 155) {
    return { shortened: raw };
  }

  const nameMatch = raw.match(/^([А-ЯЁ][а-яё]{2,18}),\s*/);
  const namePrefix = nameMatch?.[1] ? `${nameMatch[1]}, ` : '';
  const body = nameMatch ? raw.slice(nameMatch[0].length) : raw;

  const sentences = body
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length >= 2) {
    const nonGreeting = sentences.filter(
      (s) => !/^(?:добрый\s+(?:день|вечер|утро)|здравствуйте|привет)[.!]?$/i.test(s)
    );
    const pool = nonGreeting.length >= 2 ? nonGreeting : sentences;
    const factCandidate =
      pool.slice(0, -1).find((s) => /\d|%\s*|₽|руб|млн|тыс|гост|гарант|инженер|расч[её]т|пилот|смет/i.test(s)) ??
      pool[0];
    const first = factCandidate
      .replace(/^(?:чтобы не отвлекать|понимаю|вижу|согласен)[^:—\-]*[:\-—]\s*/i, '')
      .replace(/^чтобы вы понимали разницу:\s*/i, '');
    const last = pool[pool.length - 1];
    const combined = `${namePrefix}${first} ${last}`.replace(/\s+/g, ' ').trim();
    if (combined.length <= 185) {
      return { shortened: combined };
    }
    const shortFirst = truncateAtWord(first, 90).replace(/[,:;—-]+$/, '');
    const shortLast = last.length <= 85 ? last : truncateAtWord(last, 85) + (last.endsWith('?') ? '?' : '');
    const compact = `${namePrefix}${shortFirst}. ${shortLast}`.replace(/\s+/g, ' ').trim();
    return { shortened: compact };
  }

  const questionIdx = body.lastIndexOf('?');
  if (questionIdx > 30) {
    const tailPart = body.slice(Math.max(0, body.lastIndexOf('.', questionIdx - 1) + 1)).trim();
    const headPart = truncateAtWord(body.slice(0, body.length - tailPart.length), 75);
    const merged = headPart
      ? `${namePrefix}${headPart}. ${tailPart}`.replace(/\s+/g, ' ').trim()
      : `${namePrefix}${tailPart}`.trim();
    if (merged.length <= 185) return { shortened: merged };
  }

  const cut = truncateAtWord(raw, 165);
  return { shortened: /[.!?]$/.test(cut) ? cut : `${cut}?` };
}

export function runLocalBatchReanimate(
  req: BatchReanimateRequest
): { items: Array<{ id: string; message: string }> } {
  const bp = req.businessProfile;
  const rawAdvantage =
    req.companyAdvantage?.trim() ||
    bp?.competitorAdvantages?.trim() ||
    bp?.casesWithNumbers?.trim() ||
    req.learnedContext?.winningPhrases?.[0]?.trim() ||
    '';
  const cleanAdv = truncateAtWord(
    stripLabelPrefix(rawAdvantage).replace(/[.!?]+$/, '').trim(),
    72
  );
  const barter = bp?.barterBonuses?.trim()
    ? truncateAtWord(stripLabelPrefix(bp.barterBonuses.trim()).replace(/[.!?]+$/, ''), 60)
    : '';
  const items = req.leads.slice(0, 25).map((lead) => {
    const greetingName = extractLeadGreetingName(lead.name);
    const isLongSilence = lead.daysSilent > 7;
    const advBit = cleanAdv
      ? ` Опора: ${cleanAdv.charAt(0).toLowerCase()}${cleanAdv.slice(1)}.`
      : barter
        ? ` Можем включить: ${barter.charAt(0).toLowerCase()}${barter.slice(1)}.`
        : '';

    if (isLongSilence) {
      return {
        id: lead.id,
        message: withName(
          greetingName,
          `вижу, что после этапа «${lead.crmStage}» задача ушла на паузу — не буду шуметь. Поставить напоминание на следующий месяц или закрываем запрос?`
        ),
      };
    }

    if (req.segment === 'b2b') {
      return {
        id: lead.id,
        message: withName(
          greetingName,
          `по этапу «${lead.crmStage}» в ${crmName(req.crm)}.${advBit} Удобнее пересобрать расчёт по этапам или пока оставляем паузу?`
        ),
      };
    }

    return {
      id: lead.id,
      message: withName(
        greetingName,
        `без лишнего спама по запросу («${lead.crmStage}»).${advBit} Подсказать свободные окна на этой неделе или пока не в планах?`
      ),
    };
  });

  return { items };
}

function formatRuAmount(rawDigits: string): string {
  const num = Number(rawDigits.replace(/\s+/g, ''));
  if (!Number.isFinite(num) || num <= 0) return rawDigits;
  return new Intl.NumberFormat('ru-RU').format(num);
}

export function runLocalSimulateTurn(req: SimulatorTurnRequest): SimulatorTurnResponse {
  const scenario: SimulatorScenarioConfig =
    req.customScenario ??
    SIMULATOR_SCENARIOS.find((s) => s.id === req.scenarioId) ??
    SIMULATOR_SCENARIOS[0];
  const msg = req.managerMessage.trim();
  const lower = msg.toLowerCase();
  const stopMatches = detectStopPhrases(msg);

  const bp = req.businessProfile;
  const learnedTokens = Array.from(
    new Set(
      [
        ...(req.learnedContext?.winningPhrases ?? []),
        ...(req.learnedContext?.keyFacts ?? []),
        bp?.competitorAdvantages ?? '',
        bp?.casesWithNumbers ?? '',
        bp?.barterBonuses ?? '',
        scenario.backstoryFacts,
      ]
        .join(' ')
        .toLowerCase()
        .split(/[^а-яёa-z0-9]+/i)
        .filter((w) => w.length >= 5)
    )
  );
  const learnedTokenHits = learnedTokens.filter((token) => lower.includes(token)).length;
  const usedLearnedRule =
    ((req.learnedContext?.winningPhrases?.length ?? 0) > 0 ||
      Boolean(bp?.competitorAdvantages?.trim() || bp?.casesWithNumbers?.trim() || bp?.barterBonuses?.trim())) &&
    learnedTokenHits >= 2;
  const hitLearnedAntiPattern = (req.learnedContext?.antiPatterns ?? []).find((anti) => {
    const clean = anti.replace(/[«»"]/g, '').trim().toLowerCase();
    return clean.length >= 4 && lower.includes(clean);
  });

  const matchedKnowledge: string[] = [];
  if (usedLearnedRule) {
    matchedKnowledge.push('Применён рабочий аргумент/оффер из вашего паспорта бизнеса или базы знаний');
  }
  if (hitLearnedAntiPattern) {
    matchedKnowledge.push(`Нарушен запрет из базы: «${hitLearnedAntiPattern}»`);
  }

  const currentScore =
    typeof req.currentScore === 'number' && Number.isFinite(req.currentScore)
      ? Math.max(0, Math.min(100, Math.round(req.currentScore)))
      : 50;

  const clampScore = (val: number) => Math.max(0, Math.min(100, Math.round(val)));
  const buildResponse = (
    clientReply: string | null,
    status: SimulatorTurnResponse['status'],
    ropFeedback: string,
    nextScore: number
  ): SimulatorTurnResponse => {
    const score = clampScore(nextScore);
    const fbLower = ropFeedback.toLowerCase();

    let tacticUsed = 'Предметный диалог';
    if (status === 'ghosted') {
      tacticUsed = 'Повторная ошибка / Срыв';
    } else if (fbLower.includes('сократи до 2 предложений')) {
      tacticUsed = 'Хороший заход, но длинно';
    } else if (fbLower.includes('восс') && fbLower.includes('спин')) {
      tacticUsed = 'Эмпатия (Восс) + СПИН';
    } else if (fbLower.includes('восс') || fbLower.includes('ярлыкование')) {
      tacticUsed = 'Тактическая эмпатия (Восс)';
    } else if (fbLower.includes('спин')) {
      tacticUsed = 'СПИН-вопрос (Рэкхэм)';
    } else if (fbLower.includes('кэмп')) {
      tacticUsed = 'Снятие давления (Кэмп)';
    } else if (status === 'warm') {
      tacticUsed = 'Закрытие на безопасный шаг';
    } else if (score < currentScore) {
      tacticUsed = fbLower.includes('стоп') || fbLower.includes('дожим')
        ? 'Шаблонный пинг / Давление'
        : fbLower.includes('скидк')
          ? 'Скидка без ценности'
          : 'Оправдание / Уход от ответа';
    }

    let clientThought = 'Посмотрю, есть ли за этими словами конкретные цифры или опять общие фразы.';
    if (status === 'ghosted') {
      clientThought = 'Всё понятно, опять продавливают по скрипту. Нет времени на это — закрываю чат.';
    } else if (status === 'warm') {
      clientThought = 'Не спорит, не навязывается и даёт понятную проверку без риска — с таким подходом можно созвониться.';
    } else if (fbLower.includes('сократи до 2 предложений')) {
      clientThought = 'Мысль вроде здравая, но в телефоне читать это полотно некогда.';
    } else if (score < currentScore) {
      clientThought = 'Очередной менеджер по методичке. Если на следующем сообщении опять начнёт давить — заблокирую.';
    } else if (usedLearnedRule) {
      clientThought = 'Вот это уже предметный разговор про наши условия, можно присмотреться.';
    } else if (score >= 70) {
      clientThought = 'Не спорит и не давит, задаёт конкретный вопрос по делу — можно раскрыть детали.';
    }

    return {
      clientReply,
      clientThought,
      tacticUsed,
      matchedKnowledge: matchedKnowledge.length > 0 ? matchedKnowledge : undefined,
      status,
      ropFeedback,
      score,
      scoreDelta: score - currentScore,
    };
  };

  const prevClientList = req.history.filter((m) => m.role === 'client').map((m) => m.text);
  const prevClientTexts = prevClientList.join('\n').toLowerCase();
  const prevManagerTexts = req.history
    .filter((m) => m.role === 'manager')
    .map((m) => m.text.toLowerCase());

  const initialManagerCount = scenario.initialHistory.filter((m) => m.role === 'manager').length;
  const userTurnsSoFar = Math.max(0, prevManagerTexts.length - initialManagerCount);

  const isUnused = (reply: string) =>
    !prevClientTexts.includes(reply.slice(0, 32).toLowerCase());

  const sentences = msg
    .split(/[.!?…]+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const sentenceCount = sentences.length;
  const isTooLong = msg.length > 210 || sentenceCount > 3;

  const lastClientMsg = [...req.history].reverse().find((m) => m.role === 'client')?.text ?? '';
  const lastClientLower = lastClientMsg.toLowerCase();
  const clientAskedQuestion = lastClientMsg.trim().endsWith('?');

  const FIRST_STRIKE_MARKERS = [
    'шаблонных пингов',
    'клещами вытягивать',
    'как ценник на рынке',
    'расходы вслепую',
    'не люблю, когда меня дожимают',
    'смущает то, что сумму',
    'в смете был воздух',
    'а ответа нет',
    'не понял обрывка',
    'одни лозунги про опыт',
    'сплошная вода без цифр',
    'заканчивается папкой в стол',
  ];
  const prevTurnWasMistake = FIRST_STRIKE_MARKERS.some((marker) =>
    lastClientLower.includes(marker)
  );

  // 0. Грубое хамство или бессмысленный набор символов — сразу закрываем чат (< 40)
  const isRude =
    /(дурак|идиот|туп[оа]|пош[её]л|хрен|бля|сук[аи]|лох|сам[иа]?\s+виноват|ваш[иа]?\s+проблем|не\s+умничай|бред\s+нес)/i.test(
      lower
    );
  const isGibberish =
    msg.length < 2 ||
    /^(.)\1{4,}$/i.test(msg) ||
    !/[а-яёa-z0-9]/i.test(lower);

  if (isRude || isGibberish) {
    return buildResponse(
      null,
      'ghosted',
      isRude
        ? 'Грубость и перекладывание вины в деловой переписке мгновенно убивают доверие. Клиент закрыл диалог.'
        : 'Бессмысленное сообщение: клиент счёл это спамом или ошибкой и закрыл чат.',
      25
    );
  }

  // Сигналы сильного подхода (К. Восс, Д. Кэмп, СПИН, конкретика)
  const isSpinDiscovery =
    msg.includes('?') &&
    /(сколько|какой|какая|какие|как\s+сейчас|куда|где\s+теря|средний\s+чек|заявок|обращен|лидов|этап|прошл|опыт|менеджер|клиент|задач|срок|бюджет)/i.test(
      lower
    );
  const isVossEmpathy =
    /(похоже|кажется|чувству|понимаю|справедлив|логично|прав[аы]?|обжига|опаса|страх|пережива|важно\s+не|наверняка|довери|болит|слил|напряг|осадок|боитесь\s+(?:снова|слить|ошиб|потеря))/i.test(
      lower
    );
  const isCampNoPressure =
    /(пауза|не\s+в\s+приоритете|сказать\s+нет|отказаться|без\s+обязательств|не\s+навязыва|не\s+отвлека|если\s+не\s+подойд|остановимся|закроем\s+вопрос|не\s+тороп|без\s+давлен)/i.test(
      lower
    );
  const addressesMoneyOrRoi =
    /(окупа|бюджет|сумм|цифр|марж|лид|заявк|конверс|выруч|пилот|этап|минимум|недел|тест|расч[её]т|смет|бесплат|гарант|спас[её]н|возврат|разбор|аудит|\d+\s*(?:%|дн|нед|тыс|₽|руб))/i.test(
      lower
    );
  const addressesTeamOrTime =
    /(команд|менеджер|администратор|сотрудник|обуч|контрол|времени|нагруз|саботаж|за\s+вас|на\s+себя|бер[её]м|минут|часов|без\s+вашего|сами|руками|отдел|участи)/i.test(
      lower
    );
  const hasNextStepProposal =
    /(созвон|15\s*мин|10\s*(?:диалог|чат|перепис)|тест|пилот|разбор|свободн\w*\s+окн|четверг|пятниц|завтра|суббот|или\s+|удобн|формат)/i.test(
      lower
    );
  const hasEasyChoice =
    msg.includes('?') && (/(или|удобн|ближе|подойд|как\s+лучше)/i.test(lower) || msg.length >= 30);

  const hasDeliverables =
    /(пилот|аудит|разбор|настро|внедр|верн[её]м|лид|заяв|скрипт|обуч|сценари|сопровож|чат|менеджер|сдел|гарант|покаж|провер|сним)/i.test(
      lower
    );

  // Определение явных ошибок (правило 2 промахов подряд)
  const hasHardStop =
    /(?:^|[\s,!.?«"])(?:ну\s+что|алло|ау)(?=[\s,!.?»"]|$)|(?:когда\s+оплат|срочно|почему\s+молч|жду\s+ответ|последний\s+шанс|остались\s+вопросы|актуальн|вы\s+подумали)/i.test(
      lower
    );
  const isShortDirectReply = /^(да|есть|можем|делаем|конечно|ага|угу|ок|хорошо)[.!]?$/i.test(msg);
  const isBareNumber = /^\d[\d\s]{2,9}(?:₽|руб(?:лей|\.)?|р|к)?[.!]?$/i.test(msg);
  const isTooShortOrBroken =
    msg.length < 10 && !(clientAskedQuestion && isShortDirectReply) && !isBareNumber;

  const isDefensiveExcuse =
    /(мы\s+профессионал|у\s+нас\s+\d+\s+лет|лучше\s+всех|качество\s+лучше|гарантирую\s+100%|вы\s+не\s+понял|потому\s+что\s+у\s+нас)/i.test(
      lower
    );
  const isBluntPush =
    !isVossEmpathy &&
    !isCampNoPressure &&
    !hasEasyChoice &&
    /(тормоз|меша|смуща|сомнени|в\s*ч[её]м\s*(?:дело|причина|проблема)|что\s*(?:не\s+так|остановило)|почему\s+не|чего\s+жд[её]те|вам\s+не\s+нуж|надо\s+брать)/i.test(
      lower
    );
  const isBareDiscount =
    /(скидк|дешевл|уступим|подвинемся|акци[яю]|дисконт)/i.test(lower) &&
    !/(пилот|этап|убрав|сократ|пакет|базов)/i.test(lower);

  const amountMatch = msg.match(
    /(\d[\d\s]{3,9}|\d+\s*(?:тыс(?:яч)?|к))\s*(?:₽|руб(?:лей|\.)?|р\b)?/i
  );

  // А) Стоп-слова / дожим / выученные антипаттерны
  if (stopMatches.length > 0 || hasHardStop || hitLearnedAntiPattern) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        stopMatches.length > 0
          ? `Повторный шаблонный дожим (${stopMatches[0].phrase}): клиент устал от давления и закрыл чат.`
          : hitLearnedAntiPattern
            ? `Повторное нарушение правила из вашей базы («${hitLearnedAntiPattern}») — клиент закрыл диалог.`
            : 'Вы дважды подряд надавили дежурным дожимом вместо живого диалога — клиент ушёл в игнор.',
        Math.min(35, Math.max(15, currentScore - 18))
      );
    }

    const phraseNote =
      stopMatches.length > 0
        ? `Фраза ${stopMatches[0].phrase}`
        : hitLearnedAntiPattern
          ? `Запрещённый приём из базы знаний («${hitLearnedAntiPattern}»)`
          : /актуальн/i.test(lower)
            ? 'Слово «актуально»'
            : 'Прямой пинг';

    return buildResponse(
      'Слушайте, без шаблонных пингов — я весь в операционке. Если коротко и по делу: что предлагаете на старте без лишней воды?',
      'active',
      `${phraseNote} звучит как автодожим. На первый раз клиент лишь раздражённо огрызнулся — если продолжите давить или оправдываться, он закроет чат. Снимите напряжение по Воссу.`,
      Math.min(48, Math.max(40, currentScore - 8))
    );
  }

  // Б) Спор, оправдания или допрос в лоб
  if (isDefensiveExcuse || isBluntPush) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        'Вы второй раз подряд спорите или давите вопросом в лоб вместо тактической эмпатии. Клиент прекратил общение.',
        Math.min(35, Math.max(15, currentScore - 18))
      );
    }

    const reply = isDefensiveExcuse
      ? 'Одни лозунги про опыт я уже слышал от прошлых подрядчиков. Мне не регалии нужны, а понимание: что именно вы делаете в первую неделю?'
      : /смуща/i.test(lower)
        ? 'Смущает то, что сумму просите с порога, а понятных гарантий на старте я пока не вижу. Что конкретно покажете до оплаты?'
        : 'Меня ничего не «тормозит» — просто не люблю, когда меня дожимают вопросами в лоб. Давайте ближе к сути: какой первый шаг без риска?';

    return buildResponse(
      reply,
      'active',
      isDefensiveExcuse
        ? 'Оправдания и хвастовство вызывают отторжение. Не спорьте со скепсисом — признайте право на сомнение и переведите разговор в проверяемый шаг.'
        : 'Вопрос в лоб звучит как допрос. Используйте ярлыкование по Крису Воссу («Похоже, был неудачный опыт...»). Повторный нажим закроет чат.',
      Math.min(48, Math.max(40, currentScore - 8))
    );
  }

  // В) Пустая скидка без пересборки объёма
  if (isBareDiscount) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        'Повторный торг и ошибки подряд обесценили предложение — клиент ушёл в игнор.',
        Math.min(34, Math.max(15, currentScore - 18))
      );
    }

    return buildResponse(
      'Когда подрядчик сходу предлагает скидку, ощущение, что в смете был воздух. Мне не дисконт нужен, а понимание, за счёт чего это окупится.',
      'active',
      'Голая скидка обесценивает продукт (Challenger Sale). Уменьшайте риск за счёт короткого пилота, а не цены. Следующая ошибка закроет чат.',
      Math.min(48, Math.max(40, currentScore - 7))
    );
  }

  // Г) Обрывок, односложный ответ или голая цифра без ценности
  if (isTooShortOrBroken || (clientAskedQuestion && isShortDirectReply) || (isBareNumber && amountMatch)) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        'Вы второй раз подряд ответили обрывком или голой цифрой без контекста — занятой клиент закрыл переписку.',
        Math.min(34, Math.max(15, currentScore - 18))
      );
    }

    if (isBareNumber && amountMatch) {
      const rawNum = amountMatch[1].replace(/тыс\w*|к/gi, '').trim();
      const prettyAmount = /тыс|к/i.test(amountMatch[1]) ? `${rawNum} тыс.` : formatRuAmount(rawNum);
      return buildResponse(
        `${prettyAmount} — вы мне цифру как ценник на рынке кинули. Что именно за эти деньги сделаете в первую неделю и как я пойму, что это работает?`,
        'active',
        'Ошибка «цена в лоб» без наполнения: пока клиент не понял ценность первого шага, любая цифра кажется расходом. Раскройте суть в 2 предложениях.',
        Math.min(48, Math.max(40, currentScore - 6))
      );
    }

    if (clientAskedQuestion && isShortDirectReply) {
      return buildResponse(
        'Ну так напишите сразу по делу: что входит в первый шаг и сколько времени это займёт у команды? Не люблю клещами вытягивать.',
        'active',
        'Односложный ответ раздражает занятого собеседника. Дайте суть в 1–2 коротких предложениях и лёгкий вопрос.',
        Math.min(48, Math.max(40, currentScore - 6))
      );
    }

    return buildResponse(
      'Не понял обрывка — у меня переписок десяток. Напишите в двух строках, что именно предлагаете.',
      'active',
      'Слишком обрывочное сообщение без смысла и контекста. Сформулируйте мысль в 1–2 понятных фразах.',
      Math.min(46, Math.max(40, currentScore - 8))
    );
  }

  // Д) Цена+срок без наполнения
  if (
    amountMatch &&
    !hasDeliverables &&
    !isVossEmpathy &&
    !isSpinDiscovery &&
    msg.length < 75
  ) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        'Вы снова озвучили бюджет без ценности и снятия риска — клиент не видит смысла продолжать.',
        Math.min(35, Math.max(15, currentScore - 18))
      );
    }

    const rawNum = amountMatch[1].replace(/тыс\w*|к/gi, '').trim();
    const prettyAmount = /тыс|к/i.test(amountMatch[1]) ? `${rawNum} тыс.` : formatRuAmount(rawNum);
    const termMatch = msg.match(/(\d+\s*(?:месяц\w*|недел\w*|дн\w*))/i);
    const termPrefix = termMatch ? `${termMatch[1]} и ` : '';

    return buildResponse(
      `${termPrefix}${prettyAmount} ₽ — услышал. Но без понимания, что входит в эту сумму и за какой конкретный результат вы отвечаете, это расходы вслепую.`,
      'active',
      'Назвали бюджет и срок, но не показали наполнение и точку контроля результата. Приземлите следующий шаг.',
      Math.min(48, Math.max(42, currentScore - 5))
    );
  }

  // Проверка качества хода
  const strengthScore =
    (addressesMoneyOrRoi ? 1 : 0) +
    (addressesTeamOrTime ? 1 : 0) +
    (isVossEmpathy || isCampNoPressure ? 1 : 0) +
    (isSpinDiscovery || hasEasyChoice || hasNextStepProposal ? 1 : 0) +
    (usedLearnedRule ? 1 : 0);

  const learnedSuffix = usedLearnedRule
    ? ' Плюс: вы точно применили формулировку из загруженной базы знаний компании!'
    : '';

  // Е) Абстрактные обещания или полный игнор вопроса клиента без сильного приёма
  const isAbstractPromise =
    /(общий\s+рост|рост\s+прибыл|рост\s+выручк|увелич\w*\s+продаж|больше\s+денег|поднимем\s+прибыл|аналитик|диагностик)/i.test(
      lower
    ) &&
    !addressesMoneyOrRoi &&
    !isSpinDiscovery &&
    !isVossEmpathy &&
    !isCampNoPressure;

  if (isAbstractPromise) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        'Сплошная вода вместо конкретных цифр и шагов два раза подряд — клиент закрыл диалог.',
        Math.min(35, Math.max(15, currentScore - 18))
      );
    }

    return buildResponse(
      /аналитик|диагностик/i.test(lower)
        ? '«Аналитика» обычно тянется месяц и заканчивается папкой в стол. Сколько моих часов это заберёт и что увидим через неделю?'
        : 'Сплошная вода без цифр — про «рост прибыли» говорят все подрядчики. За какой конкретный показатель вы отвечаете и с чего предлагаете начать?',
      'active',
      'Собственник не верит общим лозунгам. Замените абстракции на конкретный проверяемый шаг (расчёт, аудит или короткий пилот) и уточните его ситуацию.',
      Math.min(48, Math.max(42, currentScore - 6))
    );
  }

  // Преждевременный звонок в самом начале до выявления боли
  if (
    /(созвон|поговорим\s+голосом|наберу|звонок|встреч)/i.test(lower) &&
    userTurnsSoFar === 0 &&
    !isVossEmpathy &&
    !isSpinDiscovery &&
    !addressesMoneyOrRoi
  ) {
    return buildResponse(
      'На созвоны по полчаса сейчас времени нет — проще здесь в 2 строчках. Что конкретно предлагаете на первом шаге и сколько участия от нас нужно?',
      'active',
      'Рано звать на созвон с первого сообщения, пока клиент не увидел интерес. Сначала снимите напряжение и покажите формат в чате.',
      Math.max(48, Math.min(58, currentScore + 2))
    );
  }

  // Игнор прямого вопроса клиента при отсутствии эмпатии/СПИН/конкретики
  if (clientAskedQuestion && strengthScore === 0 && !hasDeliverables) {
    if (prevTurnWasMistake) {
      return buildResponse(
        null,
        'ghosted',
        'Вы повторно проигнорировали прямой вопрос клиента — он посчитал диалог бессмысленным и закрыл чат.',
        Math.min(34, Math.max(15, currentScore - 18))
      );
    }

    return buildResponse(
      'Я вам прямой вопрос задал, а ответа нет — опять общие фразы. Если коротко: как именно вы страхуете от рисков и переплаты?',
      'active',
      'Игнорировать вопрос клиента в переписке нельзя. Коротко ответьте на его сомнение и переведите в лёгкий вопрос.',
      Math.min(47, Math.max(40, currentScore - 8))
    );
  }

  // Ж) Хороший заход по смыслу (эмпатия / СПИН / Кэмп / конкретика), НО слишком длинно (> 210 симв. или > 3 предл.)
  const isGoodMeaning = strengthScore >= 1 || hasDeliverables;
  if (isTooLong && isGoodMeaning) {
    const lowerDiscovery =
      scenario.discoveryReply.charAt(0).toLowerCase() + scenario.discoveryReply.slice(1);
    const longClientReply = isUnused('Короче, по делу — нет времени полотна читать')
      ? isSpinDiscovery
        ? `Короче, по делу — нет времени полотна читать, но по сути так: ${lowerDiscovery}`
        : 'Короче, по делу — нет времени полотна читать. Мысль понял, с чего предлагаете начать на этой неделе в 2 словах?'
      : 'Опять простыня текста — я на бегу между встречами. Ответьте в одном-двух предложениях: какой формат теста и сколько времени от нас нужно?';

    const cappedLongScore = Math.max(65, Math.min(75, userTurnsSoFar === 0 ? 69 : 73));
    return buildResponse(
      longClientReply,
      'active',
      'Хороший заход по смыслу, но сократи до 2 предложений — в мессенджере длинные тексты режут конверсию.',
      cappedLongScore
    );
  }

  // Накопление контекста по истории диалога для правила 3–4 раундов
  const coveredTeam =
    addressesTeamOrTime ||
    prevManagerTexts.some((t) =>
      /(команд|менеджер|администратор|контрол|времени|нагруз|минут|бер[её]м|сами|отдел|участи)/i.test(
        t
      )
    );
  const coveredRoi =
    addressesMoneyOrRoi ||
    prevManagerTexts.some((t) =>
      /(окупа|пилот|цифр|лид|смет|этап|тест|конверс|возврат|гарант|базов|разбор|аудит)/i.test(t)
    );

  // РАУНД 1 (userTurnsSoFar === 0): НИКОГДА не ставим warm сразу — минимум 3–4 раунда!
  if (userTurnsSoFar === 0) {
    const r1Score = Math.max(72, Math.min(79, currentScore + (usedLearnedRule ? 26 : 24)));

    if (isSpinDiscovery && isUnused(scenario.discoveryReply)) {
      return buildResponse(
        scenario.discoveryReply,
        'active',
        (isVossEmpathy
          ? 'Отличный старт: вы сняли напряжение по Воссу и задали точный СПИН-вопрос — клиент раскрыл реальные цифры. На следующем шаге предложите лёгкий тест без риска.'
          : 'Сильный СПИН-вопрос (Нил Рэкхэм): клиент сам назвал свои цифры и потери. Теперь покажите безопасный пилот и снимите страх по времени.') +
          learnedSuffix,
        r1Score
      );
    }

    if (isVossEmpathy && isUnused(scenario.empathyReply)) {
      return buildResponse(
        scenario.empathyReply,
        'active',
        'Точное «ярлыкование» по Крису Воссу: вы назвали скрытую эмоцию собеседника, и он перестал защищаться. Теперь задайте 1 короткий СПИН-вопрос о потерях.' +
          learnedSuffix,
        r1Score
      );
    }

    if (isCampNoPressure && isUnused(scenario.noPressureReply)) {
      return buildResponse(
        scenario.noPressureReply,
        'active',
        'Хороший приём Джима Кэмпа («Сначала скажите нет»): вы убрали давление и вернули клиента в диалог. Уточните масштаб проблемы одним коротким вопросом.' +
          learnedSuffix,
        r1Score
      );
    }

    return buildResponse(
      scenario.firstGoodTurnReply,
      'active',
      `Хорошее начало (${scenario.methodology}): без оправданий и давления. Закройте сомнение из ответа клиента и переведите к конкретным цифрам.${learnedSuffix}`,
      Math.max(70, Math.min(77, currentScore + (usedLearnedRule ? 24 : 22)))
    );
  }

  // РАУНД 2 (userTurnsSoFar === 1): продолжаем раскрытие боли / проверку нагрузки на команду (ещё active!)
  if (userTurnsSoFar === 1) {
    const r2Score = Math.max(
      76,
      Math.min(86, currentScore < 65 ? currentScore + 32 : currentScore + 10)
    );

    if (isSpinDiscovery && isUnused(scenario.discoveryReply)) {
      return buildResponse(
        scenario.discoveryReply,
        'active',
        'Точный СПИН-вопрос в развитии диалога: клиент открыл узкое горлышко бизнеса. Осталось показать безопасный мини-шаг без нагрузки на команду.',
        r2Score
      );
    }

    if (!coveredTeam && isUnused(scenario.teamFearReply)) {
      return buildResponse(
        scenario.teamFearReply,
        'active',
        'Отличный темп! Клиент перешёл к главному барьеру — боится нагрузки на команду и потери времени. Покажите, что запуск пройдёт без отрыва отдела, и предложите лёгкий шаг.',
        r2Score
      );
    }

    if (isUnused(scenario.firstGoodTurnReply)) {
      return buildResponse(
        scenario.firstGoodTurnReply,
        'active',
        'Хороший короткий ход — диалог стал предметным. Ответьте на ключевой риск по результату и предложите безопасный первый шаг (тест или 15-мин разбор).',
        r2Score
      );
    }

    return buildResponse(
      'Ок, по формату уже яснее. Только один момент перед решением: если за первую неделю не увидим откликов — мы ничем не связаны и просто расходимся?',
      'active',
      'Вы почти довели клиента до согласия! Снимите последний риск («без привязки / тест на малом объёме») и дайте выбор «А или Б».',
      r2Score
    );
  }

  // РАУНД 3+ (userTurnsSoFar >= 2): переводим в warm, если закрыты ключевые риски / предложен шаг; иначе ведём к 4-му раунду
  const readyToClose =
    (hasNextStepProposal || hasEasyChoice || (coveredRoi && coveredTeam) || userTurnsSoFar >= 3) &&
    strengthScore >= 1;

  if (readyToClose) {
    const finalWarmScore = Math.max(
      88,
      Math.min(95, currentScore < 75 ? currentScore + 22 : currentScore + 10)
    );

    return buildResponse(
      scenario.warmReply,
      'warm',
      `Блестящая многоходовка за ${userTurnsSoFar + 1} раунда (${scenario.methodology}): вы без дожима сняли напряжение, вскрыли боль короткими сообщениями и договорились о безопасном следующем шаге.`,
      finalWarmScore
    );
  }

  // Если на 3-м раунде ещё не было финального шага или не закрыта команда — даём мягкий переход на 4-й раунд
  if (!coveredTeam && isUnused(scenario.teamFearReply)) {
    return buildResponse(
      scenario.teamFearReply,
      'active',
      'Хорошо держите разговор! Снимите опасение по времени команды и сразу предложите 2 удобных варианта старта (А или Б).',
      Math.max(80, Math.min(85, currentScore + 6))
    );
  }

  if (isUnused('Только один момент перед решением')) {
    return buildResponse(
      'Логику понял. На старте мне нужен минимальный риск: сколько именно времени это займёт и с какого дня посмотрим первые результаты?',
      'active',
      'Клиент готов к шагу! Дайте 1–2 конкретных варианта (например, разбор 10 переписок завтра или 15-минутный созвон в четверг) — и закроете сделку в warm.',
      Math.max(81, Math.min(86, currentScore + 6))
    );
  }

  return buildResponse(
    scenario.warmReply,
    'warm',
    `Отличная серия коротких ходов (${scenario.methodology}): клиент получил ответы без давления и сам пошёл на следующий шаг.`,
    Math.max(86, Math.min(94, currentScore + 8))
  );
}

export function runLocalTeamSummary(req: TeamSummaryRequest): TeamSummaryResult {
  const total = req.records.length;
  const b2bCount = req.records.filter((r) => r.segment === 'b2b').length;
  const lowChance = req.records.filter((r) => r.chanceLevel === 'Низкий').length;
  const longSilence = req.records.filter((r) => r.silenceBucket === 'Более недели').length;

  return {
    mainPattern: `Из ${total} разобранных сделок (${b2bCount} B2B / ${total - b2bCount} B2C) основная потеря происходит на этапе после озвучивания цены или КП: ${longSilence} диалогов ушли в тишину дольше недели без лёгкого следующего шага.`,
    weeklyFocus:
      lowChance > 0
        ? `Перестать пинговать «молчунов» стоп-фразами и на этой неделе перевести ${lowChance} зависших сделок на сценарий экологичного закрытия или мягкого пилота.`
        : 'Закрепить в команде правило: каждое сообщение в мессенджере заканчивается выбором из 2 простых вариантов без давления.',
    scriptFix:
      'Добавить в скрипт правило 5 секунд: вместо «Удалось посмотреть КП?» писать «Чтобы не перегружать: сейчас ближе запуск с пилота или ставим задачу на паузу до следующего месяца?»',
  };
}

function cleanSnippet(line: string, maxLen = 140): string {
  const cleaned = line
    .replace(/^\s*(?:клиент|покупатель|заказчик|лид|менеджер|оператор|продавец|я|вы|ответ|оффер|скрипт|возражение|нельзя|запрещено|стоп)\s*(?:\([^)]+\))?\s*[:\-—]\s*/i, '')
    .replace(/^[-*•\d.)]+\s*/, '')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${truncateAtWord(cleaned, maxLen - 1)}…`;
}

export function runLocalLearnMaterial(req: LearnMaterialRequest): LearnMaterialResponse {
  const text = req.text.trim();
  const lines = text
    .split(/\r?\n/)
    .map((l) => stripTimestamp(l.trim()))
    .filter((l) => l.length > 0);

  const clientName = extractClientName(text);

  const parsedTurns: SimulatorMessage[] = [];
  for (const line of lines) {
    const managerMatch = line.match(
      /^(?:менеджер|оператор|продавец|роп|я)(?:\s+[А-ЯЁA-Z][а-яёa-z]+)?(?:\s*\([^)]+\))?\s*[:\-—]\s*(.+)$/i
    );
    if (managerMatch?.[1]) {
      parsedTurns.push({ role: 'manager', text: managerMatch[1].trim() });
      continue;
    }

    const clientMatch = line.match(/^(?:клиент|покупатель|заказчик|лид)\s*(?:\([^)]+\))?\s*[:\-—]\s*(.+)$/i);
    if (clientMatch?.[1]) {
      parsedTurns.push({ role: 'client', text: clientMatch[1].trim() });
      continue;
    }

    const namedClientMatch = line.match(/^([А-ЯЁ][а-яё]{2,18})\s*:\s*(.+)$/);
    if (
      namedClientMatch?.[1] &&
      namedClientMatch?.[2] &&
      !['Ответ', 'Оффер', 'Скрипт', 'Правило', 'Нельзя', 'Запрещено', 'Возражение', 'Отличие'].includes(
        namedClientMatch[1]
      )
    ) {
      parsedTurns.push({ role: 'client', text: namedClientMatch[2].trim() });
    }
  }

  const resolvedKind =
    req.kind === 'auto'
      ? parsedTurns.length >= 2
        ? 'dialogue'
        : 'script'
      : req.kind;

  // Извлечение цифр, сроков и офферов (keyFacts)
  const factSentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => stripTimestamp(s.trim()))
    .filter(
      (s) =>
        s.length >= 10 &&
        /(\d+(?:[.,]\d+)?\s*(?:₽|руб|тыс|млн|млрд|к\b|%|дн|нед|мес|час|мин|мм)|бесплат|гарант|пилот|этап|договор|смет|оффер|под\s+ключ|гост)/i.test(
          s
        )
    );
  const keyFacts =
    factSentences.slice(0, 3).map((s) => stripLabelPrefix(cleanSnippet(s, 110))).join(' · ') ||
    stripLabelPrefix(cleanSnippet(lines[0] ?? text, 140));

  // Извлечение возражений
  const rawObjections: string[] = [];
  for (const turn of parsedTurns) {
    if (
      turn.role === 'client' &&
      turn.text.length >= 8 &&
      /(дорог|подума|дешев|конкурент|срок|долго|партн|руковод|опыт|слил|не\s+нуж|некогда|сомнева|боюсь|скрыт|перезвон|позже|непонят|\?)/i.test(
        turn.text
      )
    ) {
      rawObjections.push(cleanSnippet(turn.text, 120));
    }
  }
  for (const line of lines) {
    const condMatch = line.match(/^(?:если|когда)\s+(.+?)\s*[—\-]\s*(.+)$/i);
    if (condMatch?.[1]) {
      rawObjections.push(cleanSnippet(condMatch[1], 120));
      continue;
    }
    if (/^(?:возражен|барьер|клиент\s+говорит)/i.test(line)) {
      const beforeAnswer = line.split(/\s*[—\-]\s*(?:ответ|говорить|решение)\s*[:\-—]/i)[0] ?? line;
      rawObjections.push(cleanSnippet(beforeAnswer, 120));
    }
  }
  if (rawObjections.length === 0) {
    const clientFirst = parsedTurns.find((t) => t.role === 'client')?.text;
    if (clientFirst) rawObjections.push(cleanSnippet(clientFirst, 120));
  }
  const objections = Array.from(new Set(rawObjections)).slice(0, 4);

  // Извлечение сильных фраз и приёмов
  const rawWinning: string[] = [];
  for (const line of lines) {
    const condMatch = line.match(/^(?:если|когда)\s+(.+?)\s*[—\-]\s*(.+)$/i);
    if (condMatch?.[2] && detectStopPhrases(condMatch[2]).length === 0) {
      const rightSide = condMatch[2]
        .replace(/^(?:не\s+спорить|не\s+оправдываться)[,.\s—\-]*/i, '')
        .replace(/^(?:ответ|говорить|решение)\s*[:\-—]\s*/i, '')
        .trim();
      const cleanedCond = cleanSnippet(rightSide, 150);
      if (cleanedCond.length >= 12) rawWinning.push(cleanedCond);
      continue;
    }

    const inlineAnswerMatch = line.match(/[—\-]\s*(?:ответ|говорить|решение)\s*[:\-—]\s*(.+)$/i);
    if (inlineAnswerMatch?.[1] && detectStopPhrases(inlineAnswerMatch[1]).length === 0) {
      const cleanedAnswer = stripLabelPrefix(cleanSnippet(inlineAnswerMatch[1], 150));
      if (cleanedAnswer.length >= 12) rawWinning.push(cleanedAnswer);
      continue;
    }

    const isMarkedGood = /^(?:ответ|удачн|оффер|говорить|лучше|скрипт|аргумент|при[её]м|главное\s+отличие|отличие)\s*[:\-—]/i.test(line);
    const isGoodManagerTurn =
      /^(?:менеджер|оператор|продавец|роп|я)(?:\s+[А-ЯЁA-Z][а-яёa-z]+)?\s*[:\-—]/i.test(line) &&
      /(понима|похоже|пилот|этап|бесплат|гарант|вариант|или\s+|разбор|тест|без\s+обяз|провер|свер)/i.test(line);
    const isGoodSentence =
      !isMarkedGood &&
      !isGoodManagerTurn &&
      /(оффер|гарант|бесплат|пилот|этап|фиксац|без\s+скрыт|выезд|замер|свер)/i.test(line) &&
      detectStopPhrases(line).length === 0;

    if ((isMarkedGood || isGoodManagerTurn || isGoodSentence) && detectStopPhrases(line).length === 0) {
      const cleaned = stripLabelPrefix(cleanSnippet(line, 150));
      if (cleaned.length >= 12) rawWinning.push(cleaned);
    }
  }
  const winningPhrases = Array.from(new Set(rawWinning)).slice(0, 4);

  // Извлечение антипаттернов
  const rawAnti: string[] = detectStopPhrases(text).map((s) => s.phrase.replace(/[«»"?.,!]/g, '').trim());
  for (const line of lines) {
    if (/^(?:нельзя|запрещено|ошибка|стоп|минус)\s*[:\-—]/i.test(line)) {
      const body = cleanSnippet(line, 160);
      const parts = body
        .split(/[,;]+/)
        .map((p) =>
          p
            .replace(/^(?:говорить|писать|использовать|упоминать|фраза|слово)\s+/i, '')
            .replace(/[«»"?.,!]+$/g, '')
            .replace(/^[«»"]+/g, '')
            .trim()
        )
        .filter((p) => p.length >= 4);
      rawAnti.push(...parts);
    }
  }
  const antiPatterns = Array.from(new Set(rawAnti)).slice(0, 5);

  // Формирование заголовка
  const baseFirstLine = (lines[0] ?? text).replace(/^скрипт(?:\s+продаж)?\s*[:\-—]?\s*/i, '');
  const rawTopicSource = stripLabelPrefix(cleanSnippet(baseFirstLine, 64))
    .replace(/\s*\([^)]+\)\s*$/, '')
    .replace(/[:.!?]+$/, '')
    .trim();
  const topicSource = truncateAtWord(rawTopicSource, 48);
  const title =
    topicSource.length >= 6
      ? topicSource.charAt(0).toUpperCase() + topicSource.slice(1)
      : `${resolvedKind === 'script' ? 'Скрипт' : 'Беседа'} (${req.segment.toUpperCase()})`;

  const priceRegex = /(\d+(?:[.,]\d+)?\s*(?:₽|руб\w*|тыс\w*|млн|млрд|к\b))/i;
  const priceMatch = text.match(priceRegex);
  const priceHint = priceMatch?.[1] ? priceMatch[1].trim() : null;
  const objectionPriceMatch = objections[0]?.match(priceRegex);
  const objectionPriceHint = objectionPriceMatch?.[1] ? objectionPriceMatch[1].trim() : null;
  const mainBarrier = objections[0]
    ? (/^(?:жмут|дорог|цена|бюджет)/i.test(objections[0])
        ? `Слушайте, у нас есть вариант дешевле (${objectionPriceHint ?? 'процентов на 20 ниже'}). Почему такая разница в цене?`
        : objections[0])
    : 'Дороговато выходит, да и у конкурентов дешевле предлагают. В чём реальная разница?';
  const clientLabelName = clientName ?? (req.segment === 'b2b' ? 'собственник' : 'клиент');

  let initialHistory: SimulatorMessage[];
  if (resolvedKind === 'dialogue' && parsedTurns.length >= 2) {
    const firstTurns = parsedTurns.slice(0, 3);
    const hasClientAtEnd = firstTurns[firstTurns.length - 1]?.role === 'client';
    initialHistory = hasClientAtEnd
      ? firstTurns
      : [
          ...firstTurns.slice(0, 2),
          {
            role: 'client',
            text: objections[0] ?? 'Пока сомневаюсь — объясните проще, в чём выгода на старте?',
          },
        ];
  } else {
    initialHistory = [
      {
        role: 'manager',
        text: priceHint
          ? `Добрый день! По вашему запросу расчёт готов — от ${priceHint}. Когда удобно запускаться?`
          : 'Добрый день! Подготовили расчёт под вашу задачу. Когда удобно стартовать?',
      },
      {
        role: 'client',
        text: mainBarrier,
      },
    ];
  }

  const learnedId = `learned_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const pricePhrase = priceHint ? `сумме ${priceHint}` : 'названной цене';
  const cleanWinningForWarm = winningPhrases[0]
    ? truncateAtWord(
        winningPhrases[0]
          .replace(/\s*\(([^)]+)\)/g, ' — $1')
          .replace(/[()]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
        85
      )
        .replace(/[.!?]+$/, '')
        .trim()
    : '';
  const scenario: SimulatorScenarioConfig = {
    id: learnedId,
    label: `${resolvedKind === 'script' ? 'Скрипт' : 'Беседа'}: ${title}`,
    methodology: `Обучено на вашем ${resolvedKind === 'script' ? 'скрипте' : 'диалоге'}`,
    profile: `${clientName ? `${clientName}, ` : ''}${clientLabelName} из загруженного ${resolvedKind === 'script' ? 'скрипта' : 'диалога'} (${req.segment.toUpperCase()}). Контекст: ${truncateAtWord(keyFacts, 120)}.`,
    backstoryFacts: `${keyFacts}${objections.length > 0 ? ` | Барьеры: ${objections.join('; ')}` : ''}`,
    initialRopHint: winningPhrases[0]
      ? `Опирайтесь на сильный заход из вашего материала («${truncateAtWord(winningPhrases[0], 90)}»), но подайте его в 1–2 коротких фразах с лёгким вопросом.`
      : `Снимите ключевой барьер («${truncateAtWord(mainBarrier, 75)}») через тактическую эмпатию и уточните задачу коротким СПИН-вопросом.`,
    initialHistory,
    firstGoodTurnReply: `Ок, по делу звучит адекватнее. Но при ${pricePhrase} всё равно хочется фактов — как это проверить до оплаты, чтобы не ошибиться?`,
    discoveryReply:
      objections.length > 1
        ? `Если честно, главная загвоздка у нас такая: ${objections[1]} Плюс важно уложиться по срокам и без скрытых доплат.`
        : `По факту сейчас тормозит риск переплатить за одно и то же. Если покажете конкретную проверку на старте — готов рассмотреть.`,
    empathyReply:
      'Вот именно — напрягает не сама цифра, а риск потом переделывать или доплачивать по ходу дела.',
    noPressureReply:
      'Спасибо, что не давите. Вопрос для меня открыт, просто хочу спокойно проверить детали на небольшом шаге.',
    teamFearReply:
      req.segment === 'b2b'
        ? 'У меня времени в обрез — сколько моего участия и согласований потребует этот первый шаг?'
        : 'У меня плотный график, поэтому важно понять, сколько времени займёт старт и что требуется от меня?',
    warmReply: cleanWinningForWarm
      ? `Логика понятная, такой подход (${cleanWinningForWarm}) мне близок. Давайте согласуем время на первый шаг!`
      : 'Ок, такой расклад меня устраивает. Давайте наметим конкретный первый шаг — пришлите удобное время.',
    isLearned: true,
    sourceKind: resolvedKind,
  };

  const summary =
    `Изучен ${resolvedKind === 'script' ? 'скрипт продаж' : 'реальный диалог'} «${title}»: ` +
    `выделено ${objections.length} барьер(а/ов), ${winningPhrases.length} рабочих формулировок и ключевые факты бизнеса. ` +
    `Знания добавлены в память Реаниматора и Тренажёра.`;

  const item: LearnedMaterialItem = {
    id: learnedId,
    kind: resolvedKind,
    title,
    createdAt: new Date().toISOString(),
    signature: text.slice(0, 120).toLowerCase().replace(/\s+/g, ' '),
    summary,
    keyFacts,
    objections,
    winningPhrases,
    antiPatterns,
    scenario,
  };

  return { item };
}

export function runLocalMarginDefend(req: MarginDefendRequest): MarginDefendResponse {
  const dealAmount = Math.max(1000, Number(req.dealAmount) || 100000);
  const marginPercent = Math.min(95, Math.max(5, Number(req.marginPercent) || 25));
  const requestedDiscount = Math.min(80, Math.max(1, Number(req.requestedDiscountPercent) || 10));

  const discountLossRub = Math.round((dealAmount * requestedDiscount) / 100);
  const baseProfitRub = Math.round((dealAmount * marginPercent) / 100);
  const profitBurnPercent = Math.min(
    100,
    Math.round((discountLossRub / Math.max(1, baseProfitRub)) * 100)
  );
  const remainingProfitPerDeal = Math.max(1, baseProfitRub - discountLossRub);
  const extraDealsNeeded = Math.max(
    1,
    Math.round((discountLossRub / remainingProfitPerDeal) * 10) / 10
  );

  const targetBudget = Math.max(1000, dealAmount - discountLossRub).toLocaleString('ru-RU');
  const lossFormatted = discountLossRub.toLocaleString('ru-RU');
  const bp = req.businessProfile;
  const adv =
    req.companyAdvantage?.trim() ||
    bp?.competitorAdvantages?.trim() ||
    bp?.casesWithNumbers?.trim() ||
    '';
  const barter = bp?.barterBonuses?.trim()
    ? truncateAtWord(stripLabelPrefix(bp.barterBonuses.trim()).replace(/[.!?]+$/, ''), 85)
    : '';
  const maxLimitNote =
    bp?.maxDiscountPercent !== undefined
      ? ` Лимит компании: не более ${bp.maxDiscountPercent}%.`
      : '';
  const clientName = extractClientName(req.clientObjection);

  const ropSummary =
    profitBurnPercent >= 40
      ? `Критично: скидка ${requestedDiscount}% (${lossFormatted} ₽) сжигает ${profitBurnPercent}% чистой прибыли.${maxLimitNote} Переведите разговор в обмен ценностью или урезание объёма.`
      : `Скидка ${requestedDiscount}% забирает ${profitBurnPercent}% прибыли по сделке (${lossFormatted} ₽).${maxLimitNote} Удержите цену через поэтапную оплату или бонус без потери маржи.`;

  return {
    discountLossRub,
    baseProfitRub,
    profitBurnPercent,
    extraDealsNeeded,
    ropSummary,
    options: [
      {
        id: 'risks',
        title: 'Разбор скрытых рисков дешёвой цены',
        subtitle: 'Без скидки — показываете, на чём экономят конкуренты',
        message: withName(
          clientName,
          adv
            ? `цену конкурента понимаю — мы тоже могли бы уронить смету, если убрать «${truncateAtWord(stripLabelPrefix(adv), 70)}». Подсказать 2 пункта в их расчёте, которые обычно вылезают доплатой уже на этапе запуска?`
            : req.segment === 'b2b'
              ? `сравнение по низу рынка понятно. Обычно разница в ${requestedDiscount}% держится на урезании гарантии или скрытых работах — сравним два расчёта построчно, чтобы вы не переплатили потом?`
              : `понимаю желание сэкономить ${lossFormatted} ₽. Часто более низкая цена получается за счёт урезания гарантии и сервиса — показать, где обычно зашиты скрытые доплаты?`
        ),
      },
      {
        id: 'value_swap',
        title: 'Неденежный обмен вместо скидки',
        subtitle: 'Цена остаётся прежней, клиент получает выгоду условиями или бонусом',
        message: withName(
          clientName,
          barter
            ? `прямую скидку ${requestedDiscount}% дать не можем — экономика фиксированная. Зато вместо дисконта включим: ${barter.charAt(0).toLowerCase()}${barter.slice(1)}. Какой вариант удобнее?`
            : req.segment === 'b2b'
              ? `прямую скидку ${requestedDiscount}% дать не можем — экономика проекта фиксированная. Зато можем разбить оплату на 2–3 этапа без переплаты или зафиксировать цену до конца квартала. Какой вариант удобнее?`
              : `скидку в деньгах сейчас не дадим, но можем зафиксировать цену и включить расширенный сервис/доставку без доплаты — это экономит сопоставимую сумму. Оформим так?`
        ),
      },
      {
        id: 'scope_trim',
        title: 'Урезание комплектации под бюджет клиента',
        subtitle: `Попадаете ровно в ${targetBudget} ₽, сохраняя вашу маржинальность`,
        message: withName(
          clientName,
          `если важно уложиться именно в ${targetBudget} ₽, давайте уберём второстепенные опции и оставим рабочий минимум — базовое качество и гарантия сохранятся. Прислать облегчённый расчёт на 2 строки?`
        ),
      },
    ],
  };
}

export function runLocalCascade(req: CascadeRequest): CascadeResponse {
  const text = req.chatOrContext.trim();
  const clientName = extractClientName(text);
  const stopMatches = detectStopPhrases(text);
  const bp = req.businessProfile;
  const adv =
    req.companyAdvantage?.trim() ||
    bp?.competitorAdvantages?.trim() ||
    bp?.casesWithNumbers?.trim() ||
    '';
  const barter = bp?.barterBonuses?.trim()
    ? truncateAtWord(stripLabelPrefix(bp.barterBonuses.trim()).replace(/[.!?]+$/, ''), 70)
    : '';
  const primaryLabel = channelName(req.primaryChannel);
  const bridgeTarget =
    req.primaryChannel === 'wazzup'
      ? 'Telegram / MAX'
      : req.primaryChannel === 'telegram'
        ? 'MAX / короткий созвон'
        : 'Telegram / короткий созвон';

  const antiSpamNotes: string[] = [];
  if (stopMatches.length > 0) {
    antiSpamNotes.push(
      `Найдены триггеры шаблонных рассылок: ${stopMatches.map((s) => `«${s.phrase}»`).join(', ')} — убраны из серии.`
    );
  }
  const hasUrl = /https?:\/\//i.test(text);
  if (hasUrl) {
    antiSpamNotes.push('В первом касании не отправляйте внешние ссылки — в WhatsApp/Wazzup это повышает риск спам-блока.');
  }
  if (antiSpamNotes.length === 0) {
    antiSpamNotes.push('Серия очищена от рекламных штампов («акция», «спецпредложение», «только сегодня») и безопасна для номера.');
  }

  return {
    antiSpamStatus: stopMatches.length > 0 || hasUrl ? 'Нужна правка' : 'Безопасно',
    antiSpamNotes,
    channelBridgeTip: `Если в ${primaryLabel} тишина после 1-го касания, на 4-й день мягко переведите диалог в ${bridgeTarget} (один личный голос/кружок без ссылок снижает риск бана на 70%).`,
    steps: [
      {
        dayLabel: 'День 1',
        channelLabel: primaryLabel,
        goal: 'Вернуть в диалог через пользу без давления и ссылок',
        message: withName(
          clientName,
          adv
            ? `вернулся не с дожимом — подготовили 2 коротких расчёта с учётом «${truncateAtWord(stripLabelPrefix(adv), 65)}». Прислать сюда скрин в 2 цифры для ориентира?`
            : barter
              ? `без спешки: собрал 2 варианта по задаче, плюс можем включить ${barter.charAt(0).toLowerCase()}${barter.slice(1)}. Какой расклад прислать: 1 или 2?`
              : `без спешки: собрал по вашей задаче 2 варианта решения — базовый и с запасом. Какой расклад прислать для ориентира: 1 или 2?`
        ),
      },
      {
        dayLabel: 'День 4',
        channelLabel: `Мост → ${bridgeTarget}`,
        goal: 'Сменить формат (короткое 15-сек голосовое или переход в другой мессенджер)',
        message: withName(
          clientName,
          `чтобы не засорять чат длинными текстами, записал 15-секундный разбор по вашему вопросу. Удобнее скинуть сюда или в ${req.primaryChannel === 'telegram' ? 'MAX' : 'Telegram'}?`
        ),
      },
      {
        dayLabel: 'День 10',
        channelLabel: primaryLabel,
        goal: 'Экологичное закрытие по К. Воссу (разрешаем отказать)',
        message: withName(
          clientName,
          req.segment === 'b2b'
            ? `чтобы не дёргать лишний раз: задача по проекту ещё в планах или вопрос уже закрыли? Ответьте одной цифрой: 1 — вернёмся позже, 2 — закрываю заявку.`
            : `подскажите честно, чтобы я не отвлекал: вопрос ещё в приоритете или уже нашли вариант? Можно просто «да» или «нет».`
        ),
      },
    ],
  };
}

export function runLocalShiftAudit(req: ShiftAuditRequest): ShiftAuditResult {
  const raw = req.rawTranscripts.trim();
  const check = Math.max(5000, Number(req.averageCheck) || 50000);
  const blocks = raw
    .split(/\n\s*={3,}\s*\n|\n-{3,}\n|\n(?=(?:Менеджер|Сотрудник)\s+[А-ЯЁA-Z])/i)
    .map((b) => b.trim())
    .filter((b) => b.length >= 15);

  const chunks = blocks.length > 0 ? blocks : [raw];
  const byManager = new Map<
    string,
    { count: number; scoreSum: number; stopCount: number; barePriceCount: number; discountCount: number; noQuestionCount: number }
  >();

  chunks.forEach((block, idx) => {
    const mgrMatch = block.match(/^(?:Менеджер|Сотрудник)\s*[:\-]?\s*([А-ЯЁA-Z][а-яёa-z]{1,20})/m);
    const managerName = mgrMatch?.[1] ?? `Менеджер ${(idx % 3) + 1}`;
    const lower = block.toLowerCase();
    const stops = detectStopPhrases(block).length;
    const hasBarePrice = /\d+\s*(?:000|к\b|₽|руб)/i.test(block) && !/(входит|гарант|окупа|этап|пилот|расч[её]т)/i.test(lower);
    const gaveDiscount = /(скидк|уступим|подвинемся)/i.test(lower);
    const hasQuestion = block.includes('?');

    let score = 82;
    if (stops > 0) score -= 22 * Math.min(2, stops);
    if (hasBarePrice) score -= 18;
    if (gaveDiscount) score -= 14;
    if (!hasQuestion) score -= 12;
    score = Math.max(25, Math.min(96, score));

    const prev = byManager.get(managerName) ?? {
      count: 0,
      scoreSum: 0,
      stopCount: 0,
      barePriceCount: 0,
      discountCount: 0,
      noQuestionCount: 0,
    };
    prev.count += 1;
    prev.scoreSum += score;
    if (stops > 0) prev.stopCount += 1;
    if (hasBarePrice) prev.barePriceCount += 1;
    if (gaveDiscount) prev.discountCount += 1;
    if (!hasQuestion) prev.noQuestionCount += 1;
    byManager.set(managerName, prev);
  });

  const managers: ManagerAuditRow[] = Array.from(byManager.entries()).map(([managerName, st]) => {
    const avgScore = Math.round(st.scoreSum / Math.max(1, st.count));
    const mistakeFactor = st.stopCount + st.barePriceCount + st.discountCount;
    const leakRub = Math.round(Math.max(mistakeFactor, st.count * (avgScore < 65 ? 1 : 0.35)) * check * 0.45);

    let mainMistake = 'Диалоги ведутся ровно, но не хватает выбора «А или Б» в конце.';
    let nextShiftAction = 'Завершать каждое сообщение вопросом на 5 секунд.';

    if (st.stopCount >= st.barePriceCount && st.stopCount > 0) {
      mainMistake = 'Использует шаблонные пинги («актуально», «подумали») — клиенты уходят в игнор.';
      nextShiftAction = 'Запретить стоп-слова и проверять черновики в «Анти-слив».';
    } else if (st.barePriceCount > 0) {
      mainMistake = 'Бросает цену в лоб без показа ценности и вилки вариантов.';
      nextShiftAction = 'Перед ценой показывать 2 строки пользы и давать 2 комплектации.';
    } else if (st.discountCount > 0) {
      mainMistake = 'Сдаёт скидку вместо неденежного обмена или сужения объёма.';
      nextShiftAction = 'Отработать 3 раунда в «Защитнике маржи» перед сменой.';
    }

    return {
      managerName,
      dialoguesCount: st.count,
      score: avgScore,
      leakRub,
      mainMistake,
      nextShiftAction,
    };
  });

  managers.sort((a, b) => a.score - b.score);
  const totalDialogues = chunks.length;
  const totalLeakRub = managers.reduce((s, m) => s + m.leakRub, 0);
  const shiftScore = Math.round(
    managers.reduce((s, m) => s + m.score * m.dialoguesCount, 0) / Math.max(1, totalDialogues)
  );
  const worst = managers[0];

  return {
    shiftScore,
    totalDialogues,
    totalLeakRub,
    topMistake: worst?.mainMistake ?? 'Потеря инициативы на этапе цены.',
    ownerSummary: `Проверено диалогов: ${totalDialogues}. Расчётные потери за смену — ${totalLeakRub.toLocaleString('ru-RU')} ₽. Главная точка роста: подтянуть ${worst?.managerName ?? 'команду'} в «Тренажёре» и убрать цену в лоб без ценности.`,
    managers,
  };
}

export function runLocalClientRecon(req: ClientReconRequest): ClientReconResult {
  const query = req.companyOrUrl.trim();
  const domainMatch = query.match(/(https?:\/\/[^\s,]+|(?:[a-zA-Z0-9-]+\.)+(?:ru|рф|com|net|org|io|ai|by|kz|uz|pro|studio|tech|shop|online|digital|store))/i);
  const url = domainMatch?.[1]
    ? /^https?:\/\//i.test(domainMatch[1])
      ? domainMatch[1]
      : `https://${domainMatch[1]}`
    : '';
  const cleanName = query.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const bpAdvantage = req.businessProfile?.competitorAdvantages?.trim()
    ? truncateAtWord(req.businessProfile.competitorAdvantages.trim(), 85)
    : 'показать экономию бюджета и прозрачный расчёт по этапам';

  return {
    targetQuery: query,
    companyName: cleanName,
    companySummary: `Предварительный разбор компании «${cleanName}» (для живого поиска по сайту и новостям запустите серверную версию с Google Search).`,
    offeringsAndFocus: [
      req.segment === 'b2b'
        ? 'Основной фокус на корпоративных заказчиках и сроках поставки'
        : 'Прямая работа с частными клиентами и быстрый цикл заявки',
      'Высокая чувствительность к скорости ответа и прозрачности сметы',
    ],
    painPointsOrGaps: [
      `Потеря заявок на этапе после отправки цены — можно усилить за счёт: ${bpAdvantage.toLowerCase()}`,
      'Недостаточно быстрая отработка сравнений с конкурентами',
    ],
    personalizationHooks: [
      `Изучил специфику «${cleanName}»: вижу 2 способа сократить потери заявок на первом касании`,
      'Привязка к текущей задаче клиента и быстрый тестовый шаг без лишнего согласования',
    ],
    readyIcebreaker: `Коллеги, посмотрел специфику «${cleanName}» перед следующим шагом — вижу пару точек, где можно быстрее выйти на окупаемость без раздувания сметы. Прислать короткую выжимку в 3 строчки или обсудим за 5 минут?`,
    sources: url ? [{ title: cleanName, url }] : [],
    isLiveSearch: false,
  };
}
