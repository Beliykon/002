import { detectStopPhrases } from '../data/presets';
import type {
  AnalysisResult,
  AnalyzeRequest,
  BatchReanimateRequest,
  ChanceLevel,
  CrmSystem,
  DraftCheckRequest,
  DraftCheckResult,
  MessengerChannel,
  ObjectionReplyRequest,
  SimulatorTurnRequest,
  SimulatorTurnResponse,
  TeamSummaryRequest,
  TeamSummaryResult,
} from '../types/reanimator';

function extractClientName(text: string): string | null {
  const labeledMatch = text.match(/Клиент\s*\(([^,)\n]{2,24})/i);
  if (labeledMatch?.[1]) {
    const candidate = labeledMatch[1].trim().split(/\s+/)[0];
    if (candidate.length >= 2) return candidate;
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
  return name ? `${name}, ${sentence.charAt(0).toLowerCase()}${sentence.slice(1)}` : sentence;
}

export function runLocalAnalyze(req: AnalyzeRequest): AnalysisResult {
  const text = req.chatText.trim();
  const lower = text.toLowerCase();
  const name = extractClientName(text);
  const stopMatches = detectStopPhrases(text);
  const advantage = req.companyAdvantage?.trim();
  const hasPrice = /\d+\s?(?:000|к\b|₽|руб|тыс)/i.test(text) || lower.includes('прайс') || lower.includes('стоим');
  const hasKp = lower.includes('кп') || lower.includes('предложен') || lower.includes('смет') || lower.includes('презентац');
  const hasThink = lower.includes('подума') || lower.includes('передал') || lower.includes('финдир') || lower.includes('руковод');
  const hasCompetitor = lower.includes('дешев') || lower.includes('конкурент') || lower.includes('други');

  let verdict = `Менеджер потерял инициативу в ${channelName(req.channel)}: после ответа клиент ушёл в паузу, так как не получил лёгкого следующего шага.`;
  if (stopMatches.length > 0) {
    verdict = `Сделка застряла из-за стоп-фраз (${stopMatches.map((s) => s.phrase).join(', ')}): клиент почувствовал шаблонный пинг из ${crmName(req.crm)} и замолчал.`;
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

  const advSuffix = advantage ? ` Как вариант, можем начать с короткого формата: ${advantage}.` : '';

  const s1 =
    req.segment === 'b2b'
      ? withName(
          name,
          `чтобы вы не тратили время на разбор цифр в одиночку: на прошлой неделе похожая команда в ${crmName(req.crm)} вышла на окупаемость за первый месяц без перестройки текущих процессов.${advSuffix} Подскажите, для вас сейчас важнее ускорить запуск или сначала закрыть вопрос по бюджету?`
        )
      : withName(
          name,
          `подготовил короткую подсказку по вашей задаче, чтобы проще сориентироваться без лишних созвонов.${advSuffix} Вам ближе базовый вариант под ключ или расширенный с запасом по срокам?`
        );

  const s2 =
    req.segment === 'b2b'
      ? withName(
          name,
          `понимаю, что сейчас в приоритете операционка и лишние созвоны ни к чему. Если большой пакет пока не укладывается в планы, можем вынести 1-й этап в короткий пилот на неделю — показать расчёт в 3 строчках?`
        )
      : withName(
          name,
          `не хочется отвлекать лишними сообщениями. Если удобнее, подберу 2 спокойных варианта по бюджету и срокам без обязательств — сориентировать по датам на этой неделе или ближе к следующей?`
        );

  const s3 =
    req.segment === 'b2b'
      ? withName(
          name,
          `чтобы не держать открытую задачу в ${crmName(req.crm)} и не шуметь в ${channelName(req.channel)}: если проект поставили на паузу, просто напишите «пауза» — я закрою обращение и вернусь, когда скажете.`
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
        ? `Перед тем как называть цену в ${channelName(req.channel)}, давать 2-3 строки контекста результата и предлагать вилку из 2 вариантов.`
        : `Фиксировать в конце сообщения лёгкий вопрос на 5 секунд («А или Б»), чтобы клиент не уходил в «подумаю».`;

  return {
    diagnosis: { verdict, chanceLevel, chanceNote },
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
  const advantage = req.companyAdvantage?.trim();
  const isB2b = req.segment === 'b2b';

  switch (req.objection) {
    case 'expensive':
      return {
        reply: withName(
          name,
          isB2b
            ? `согласен, сумма ощутимая, поэтому не предлагаю сразу идти в полный объём.${advantage ? ` Можно зайти через ${advantage}.` : ''} Какой потолок по бюджету на первый этап был бы комфортным, чтобы я пересобрал смету без потери результата?`
            : `понимаю, бюджет важен.${advantage ? ` У нас как раз есть вариант: ${advantage}.` : ''} Если разбить задачу на базовый минимум без допов, уложимся заметно мягче — прислать такой расчёт?`
        ),
        rationale: 'Не спорим с ценой, убираем давление и переводим разговор в удобный первый шаг или бюджетную рамку.',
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

  const riskLevel: DraftCheckResult['riskLevel'] =
    stopMatches.length > 0 || issues.length >= 3
      ? 'Высокий'
      : issues.length >= 1
        ? 'Средний'
        : 'Низкий';

  const name = extractClientName(draft) || extractClientName(req.contextText ?? '');
  const rewrittenMessage =
    req.segment === 'b2b'
      ? withName(
          name,
          `чтобы не отвлекать лишними звонками в ${channelName(req.channel)}: если задача ещё в планах на этот месяц, подскажите, что сейчас важнее — сравнить 2 варианта бюджета или посмотреть короткий кейс по вашей нише?`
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

export function runLocalBatchReanimate(
  req: BatchReanimateRequest
): { items: Array<{ id: string; message: string }> } {
  const advantage = req.companyAdvantage?.trim();
  const items = req.leads.slice(0, 25).map((lead) => {
    const firstName = lead.name.split(/[\s(]/)[0]?.trim() || lead.name;
    const isLongSilence = lead.daysSilent > 7;
    const advBit = advantage ? ` Можем начать с лёгкого шага — ${advantage}.` : '';

    if (isLongSilence) {
      return {
        id: lead.id,
        message: `${firstName}, вижу, что после этапа «${lead.crmStage}» задача ушла из приоритета — не буду отвлекать. Если вернётесь к вопросу позже, подскажите, поставить напоминание на следующий месяц или закрываем обращение?`,
      };
    }

    if (req.segment === 'b2b') {
      return {
        id: lead.id,
        message: `${firstName}, чтобы не потерять контекст по этапу «${lead.crmStage}» в ${crmName(req.crm)}:${advBit} сейчас удобнее пересобрать расчёт под меньший объём или пока оставляем паузу?`,
      };
    }

    return {
      id: lead.id,
      message: `${firstName}, не хочется шуметь в чате без повода.${advBit} По вашему запросу («${lead.crmStage}») подсказать свободные окна на этой неделе или пока не в планах?`,
    };
  });

  return { items };
}

export function runLocalSimulateTurn(req: SimulatorTurnRequest): SimulatorTurnResponse {
  const msg = req.managerMessage.trim();
  const lower = msg.toLowerCase();
  const stopMatches = detectStopPhrases(msg);

  const hasPressure =
    /(?:^|[\s,!.?«"])(?:ну\s+что|алло|ау)(?=[\s,!.?»"]|$)|(?:когда\s+оплат|срочно|почему\s+молч|жду\s+ответ|последний\s+шанс|остались\s+вопросы|актуальн)/i.test(
      lower
    );
  const isTooShortOrBroken = msg.length < 10;
  const isWallOfText = msg.length > 320;

  if (stopMatches.length > 0 || hasPressure || isTooShortOrBroken || isWallOfText) {
    let reason = 'Сообщение звучит сухо или как шаблонный пинг без ценности для клиента.';
    if (stopMatches.length > 0) {
      reason = `Фраза ${stopMatches[0].phrase} — жёсткое стоп-слово 2027 года: клиент сразу видит дожим из CRM и закрывает чат.`;
    } else if (/актуальн/i.test(lower)) {
      reason = 'Слово «актуально» мгновенно считывается как автоворонка. Заменяйте на «в приоритете» или снимайте напряжение.';
    } else if (isTooShortOrBroken) {
      reason = 'Слишком обрывочное сообщение без контекста и уважения к собеседнику — клиент молча закрыл диалог.';
    } else if (isWallOfText) {
      reason = 'Слишком длинное полотно текста для мессенджера: клиент не стал читать с экрана телефона.';
    } else if (hasPressure) {
      reason = 'Чувствуется давление или упрёк в паузе — клиент не хочет оправдываться и уходит в игнор.';
    }

    return {
      clientReply: null,
      status: 'ghosted',
      ropFeedback: reason,
      scoreDelta: -20,
    };
  }

  const hasValueOrChoice =
    msg.includes('?') &&
    (/(или|вариант|пилот|пример|кейс|бюджет|пауза|удобнее|не в приоритете|без обязательств|разбор|расч[её]т|сравн)/i.test(
      lower
    ) ||
      msg.length >= 45);

  const managerTurns = req.history.filter((m) => m.role === 'manager').length;

  if (hasValueOrChoice && (managerTurns >= 1 || msg.length >= 55)) {
    const warmReplies: Record<string, string> = {
      price_shock:
        'Ок, вот так понятнее. Пришлите короткий расчёт базового этапа — завтра утром посмотрю и отвечу.',
      kp_ghost:
        'Спасибо, без давления реально проще обсудить. Да, давайте сверим по минимальному запуску — какие там сроки?',
      competitor:
        'Логично, на доплаты мы как раз не обратили внимания. Скиньте 2-3 пункта, на что смотреть в смете, сравню.',
    };
    return {
      clientReply:
        warmReplies[req.scenarioId] ??
        'Хорошо, такой вариант интересен. Напишите кратко условия, обсудим.',
      status: 'warm',
      ropFeedback:
        'Сильный ход: сняли давление, дали конкретный смысл и оставили лёгкий вопрос на 5 секунд. Клиент вернулся в диалог.',
      scoreDelta: 25,
    };
  }

  const activeReplies: Record<string, string> = {
    price_shock:
      'Да я в целом видел цифры, просто 120 тысяч в месяц сейчас ощутимо. А проще вариант есть?',
    kp_ghost:
      'Мы пока не успели плотно сесть за ваше КП, много текучки. В двух словах — в чём там главный плюс?',
    competitor:
      'Ну другие обещают примерно то же самое, только дешевле на треть. Почему у вас дороже?',
  };

  return {
    clientReply:
      activeReplies[req.scenarioId] ??
      'Понял, но пока до конца не уверен, нужно ли нам это прямо сейчас.',
    status: 'active',
    ropFeedback:
      'Клиент откликнулся, но настроен скептически. Следующим сообщением дайте конкретную пользу или предложите выбор из 2 вариантов без давления.',
    scoreDelta: 5,
  };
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
