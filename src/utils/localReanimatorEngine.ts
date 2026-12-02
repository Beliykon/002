import { detectStopPhrases } from '../data/presets';
import { SIMULATOR_SCENARIOS } from '../data/simulatorPlaybooks';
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

function formatRuAmount(rawDigits: string): string {
  const num = Number(rawDigits.replace(/\s+/g, ''));
  if (!Number.isFinite(num) || num <= 0) return rawDigits;
  return new Intl.NumberFormat('ru-RU').format(num);
}

export function runLocalSimulateTurn(req: SimulatorTurnRequest): SimulatorTurnResponse {
  const scenario =
    SIMULATOR_SCENARIOS.find((s) => s.id === req.scenarioId) ?? SIMULATOR_SCENARIOS[0];
  const msg = req.managerMessage.trim();
  const lower = msg.toLowerCase();
  const stopMatches = detectStopPhrases(msg);

  const prevClientList = req.history.filter((m) => m.role === 'client').map((m) => m.text);
  const prevClientTexts = prevClientList.join('\n').toLowerCase();
  const prevManagerTexts = req.history
    .filter((m) => m.role === 'manager')
    .map((m) => m.text.toLowerCase());

  const initialManagerCount = scenario.initialHistory.filter((m) => m.role === 'manager').length;
  const userTurnsSoFar = Math.max(0, prevManagerTexts.length - initialManagerCount);

  const isUnused = (reply: string) =>
    !prevClientTexts.includes(reply.slice(0, 32).toLowerCase());

  const hasHardStop =
    /(?:^|[\s,!.?«"])(?:ну\s+что|алло|ау)(?=[\s,!.?»"]|$)|(?:когда\s+оплат|срочно|почему\s+молч|жду\s+ответ|последний\s+шанс|остались\s+вопросы|актуальн)/i.test(
      lower
    );

  const lastClientMsg = [...req.history].reverse().find((m) => m.role === 'client')?.text ?? '';
  const clientAskedQuestion = lastClientMsg.trim().endsWith('?');
  const isShortDirectReply = /^(да|есть|можем|делаем|конечно|ага|угу)[.!]?$/i.test(msg);
  const isBareNumber = /^\d[\d\s]{2,9}(?:₽|руб(?:лей|\.)?|р|к)?[.!]?$/i.test(msg);
  const isTooShortOrBroken =
    msg.length < 10 && !(clientAskedQuestion && isShortDirectReply) && !isBareNumber;
  const isWallOfText = msg.length > 340;

  if (stopMatches.length > 0 || hasHardStop || isTooShortOrBroken || isWallOfText) {
    let reason =
      'Сообщение выглядит как обрывочный или шаблонный пинг без уважения ко времени собеседника.';
    if (stopMatches.length > 0) {
      reason = `Фраза ${stopMatches[0].phrase} — жёсткое стоп-слово: клиент сразу считывает шаблонный дожим из CRM и закрывает чат.`;
    } else if (/актуальн/i.test(lower)) {
      reason =
        'Слово «актуально» звучит как автоворонка. В 2027 году заменяйте его на «в приоритете» или снимайте напряжение.';
    } else if (isTooShortOrBroken) {
      reason =
        'Обрывочное сообщение без смысла и контекста: занятой человек не будет догадываться, что вы имели в виду, и просто закроет переписку.';
    } else if (isWallOfText) {
      reason =
        'Длинная простыня текста: руководитель не читает трактаты в мессенджере между встречами.';
    } else if (hasHardStop) {
      reason =
        'Прямой дожим и давление на чувство вины: в ответ собеседник просто перестаёт выходить на связь.';
    }

    return {
      clientReply: null,
      status: 'ghosted',
      ropFeedback: reason,
      scoreDelta: -20,
    };
  }

  // 1. Ответ одним словом («есть», «да») в ответ на вопрос клиента
  if (clientAskedQuestion && isShortDirectReply) {
    if (prevClientTexts.includes('клещами вытягивать')) {
      return {
        clientReply: null,
        status: 'ghosted',
        ropFeedback:
          'Собеседник устал вытягивать из вас условия по одному слову и закрыл чат. В переписке сразу давайте суть: формат + срок + результат.',
        scoreDelta: -20,
      };
    }
    return {
      clientReply:
        'Ну так напишите сразу по делу: что конкретно туда входит, сколько стоит и сколько времени от нас потребуется? Не люблю клещами вытягивать.',
      status: 'active',
      ropFeedback:
        'Ответ одним словом раздражает занятого клиента: вы заставляете его задавать лишние вопросы. Раскройте суть в 2 коротких предложениях.',
      scoreDelta: -5,
    };
  }

  const isSpinDiscovery =
    msg.includes('?') &&
    /(сколько|какой|какая|какие|как\s+сейчас|куда|где\s+теря|средний\s+чек|заявок|обращен|лидов|этап|прошл|опыт|менеджер)/i.test(
      lower
    );
  const isVossEmpathy =
    /(похоже|кажется|чувству|понимаю|справедлив|логично|прав[аы]?|обжига|боитесь|опаса|страх|пережива|важно\s+не|наверняка|довери)/i.test(
      lower
    );

  // 2. Голая цифра («100000») или цена+срок без наполнения («1 месяц и 100000 рублей»)
  const amountMatch = msg.match(/(\d[\d\s]{3,9}|\d+\s*(?:тыс(?:яч)?|к))\s*(?:₽|руб(?:лей|\.)?|р\b)?/i);
  const hasDeliverables =
    /(пилот|аудит|разбор|настро|внедр|верн[её]м|лид|заяв|скрипт|обуч|сценари|сопровож|чат|менеджер|сдел|гарант)/i.test(
      lower
    );

  if (isBareNumber && amountMatch) {
    const rawNum = amountMatch[1].replace(/тыс\w*|к/gi, '').trim();
    const prettyAmount = /тыс|к/i.test(amountMatch[1])
      ? `${rawNum} тыс.`
      : formatRuAmount(rawNum);
    if (prevClientTexts.includes('как ценник на рынке')) {
      return {
        clientReply: null,
        status: 'ghosted',
        ropFeedback:
          'Вы повторно скинули голую цифру без объяснения ценности. Клиент счёл диалог пустым и закрыл чат.',
        scoreDelta: -20,
      };
    }
    return {
      clientReply: `${prettyAmount} — цифру понял, но вы мне её как ценник на рынке кинули 🙂 Что именно за эти ${prettyAmount} рублей будет сделано в первую неделю и какой результат я увижу?`,
      status: 'active',
      ropFeedback:
        'Ошибка «цена в лоб» без ценности (классика СПИН-продаж): цифра сама по себе ничего не значит, пока клиент не понял, какую боль она закрывает.',
      scoreDelta: -5,
    };
  }

  if (
    amountMatch &&
    !hasDeliverables &&
    !isVossEmpathy &&
    !isSpinDiscovery &&
    msg.length < 75 &&
    !prevClientTexts.includes('те же расходы вслепую')
  ) {
    const rawNum = amountMatch[1].replace(/тыс\w*|к/gi, '').trim();
    const prettyAmount = /тыс|к/i.test(amountMatch[1])
      ? `${rawNum} тыс.`
      : formatRuAmount(rawNum);
    const termMatch = msg.match(/(\d+\s*(?:месяц\w*|недел\w*|дн\w*))/i);
    const termPrefix = termMatch ? `${termMatch[1]} и ` : '';
    return {
      clientReply: `${termPrefix}${prettyAmount} ₽ — услышал. Но без понимания, что конкретно вы делаете руками за этот срок и что будет, если заявок не прибавится, это выглядит как те же расходы вслепую.`,
      status: 'active',
      ropFeedback:
        'Назвали срок и сумму, но не показали наполнение и снятие риска. Сначала дайте суть первого шага и точку контроля результата, а потом бюджет.',
      scoreDelta: 0,
    };
  }

  // 3. Вопрос в лоб / допрос («что смущает», «что тормозит»)
  const isBluntPush =
    /(тормоз|меша|боитесь|смуща|сомнени|в\s*ч[её]м\s*(?:дело|причина|проблема)|что\s*(?:не\s+так|остановило)|почему\s+не|чего\s+жд[её]те|вам\s+не\s+нуж|надо\s+брать|качество\s+лучше|мы\s+профессионал)/i.test(
      lower
    );
  if (isBluntPush) {
    const alreadyPushed =
      prevClientTexts.includes('не люблю, когда меня дожимают') ||
      prevClientTexts.includes('смущает то');
    if (alreadyPushed) {
      return {
        clientReply: null,
        status: 'ghosted',
        ropFeedback:
          'Вы повторно надавили в больную точку вместо тактической эмпатии (по Крису Воссу). Диалог закрыт.',
        scoreDelta: -20,
      };
    }
    return {
      clientReply: /смуща/i.test(lower)
        ? 'Смущает то, что сумму просите с порога, а я пока не вижу ни понимания нашей специфики, ни защиты от очередного слива бюджета. Прошлые подрядчики так же красиво заходили.'
        : 'Меня ничего не «тормозит» — просто не люблю, когда меня дожимают вопросами в лоб. У нас уже были подрядчики, которые обещали рост, а по факту съели время и бюджет.',
      status: 'active',
      ropFeedback:
        'Вопрос в лоб («что смущает / тормозит») звучит как допрос. Вместо него используйте ярлыкование по Крису Воссу: «Похоже, был негативный опыт с подрядчиками...»',
      scoreDelta: -10,
    };
  }

  // 4. Пустая скидка без пересборки объёма
  const isBareDiscount =
    /(скидк|дешевл|уступим|подвинемся|акци[яю])/i.test(lower) &&
    !/(пилот|этап|убрав|сократ|пакет|базов)/i.test(lower);
  if (isBareDiscount && !prevClientTexts.includes('в смете был воздух')) {
    return {
      clientReply:
        'Когда подрядчик сходу предлагает скидку, у меня ощущение, что изначально в смете был воздух. Мне не скидка нужна, а понимание, за счёт чего это окупится.',
      status: 'active',
      ropFeedback:
        'Голая скидка обесценивает ваш продукт (правило Challenger Sale). Снижайте порог входа за счёт сокращения первого шага (пилота), а не дисконта.',
      scoreDelta: -5,
    };
  }

  // 5. Преждевременный призыв на созвон
  const isPrematureCall =
    /(созвон|поговорим\s+голосом|наберу|звонок|встреч)/i.test(lower) &&
    userTurnsSoFar === 0 &&
    !prevClientTexts.includes('отгрузками');
  if (isPrematureCall) {
    return {
      clientReply:
        'На созвоны по полчаса у меня времени нет — проще здесь в двух строках прочитать. Что конкретно вы предлагаете сделать на первом шаге и сколько это требует нашего участия?',
      status: 'active',
      ropFeedback:
        'Время клиента дороже денег: звать на созвон до того, как возник интерес в чате — частая ошибка. Сначала дайте пользу текстом.',
      scoreDelta: 0,
    };
  }

  // 6. Реакция на абстрактную «аналитику» или «общий рост прибыли»
  if (
    /(аналитик|аудит|диагностик|изуч\w*\s+бизнес)/i.test(lower) &&
    !/(пилот|недел|дн|%|\d+|бесплат|без\s+доступ)/i.test(lower) &&
    !prevClientTexts.includes('пылится в папке')
  ) {
    return {
      clientReply:
        '«Аналитика бизнеса» звучит красиво, но обычно это месяц переписок, куча таблиц от меня и отчёт на 40 слайдов, который потом пылится в папке. Сколько моих часов это заберёт и что изменится уже через неделю?',
      status: 'active',
      ropFeedback:
        'Слова «аналитика» и «аудит» пугают долгой вознёй. Уточните формат (по книге The Mom Test): разбор 5–10 ваших переписок за 1 день без отрыва от работы.',
      scoreDelta: 5,
    };
  }

  if (
    /(общий\s+рост|рост\s+прибыл|рост\s+выручк|увелич\w*\s+продаж|больше\s+денег|поднимем\s+прибыл)/i.test(
      lower
    ) &&
    !/(возврат|конверс|зависл|пилот|\d+\s*(?:%|дн|нед|тыс|₽))/i.test(lower) &&
    !prevClientTexts.includes('закупки, и сезон')
  ) {
    return {
      clientReply:
        '«Рост прибыли» мне каждые вторые подрядчики обещают 🙂 На прибыль влияют и закупки, и сезон. За какую конкретную цифру вы отвечаете руками — возврат зависших лидов, конверсию или скорость ответа?',
      status: 'active',
      ropFeedback:
        'Предприниматель не верит абстрактному «росту прибыли». Приземлите выгоду в конкретный рычаг: возврат молчащих сделок из CRM или рост записи.',
      scoreDelta: 0,
    };
  }

  // 7. Книжные приёмы: СПИН-вопросы / Тактическая эмпатия (Восс) / Право на отказ (Кэмп)
  const isCampNoPressure =
    /(пауза|не\s+в\s+приоритете|сказать\s+нет|отказаться|без\s+обязательств|не\s+навязыва|не\s+отвлека|если\s+не\s+подойд|остановимся|закроем\s+вопрос)/i.test(
      lower
    );

  const addressesMoneyOrRoi =
    /(окупа|бюджет|сумм|цифр|марж|лид|заявк|конверс|выруч|пилот|этап|минимум|недел|тест|расч[её]т|смет|бесплат|гарант|спас[её]н|возврат|\d+\s*(?:%|дн|нед|тыс|₽|руб))/i.test(
      lower
    );
  const addressesTeamOrTime =
    /(команд|менеджер|администратор|сотрудник|обуч|контрол|времени|нагруз|саботаж|за\s+вас|на\s+себя|бер[её]м|минут|часов|без\s+вашего|сами|руками)/i.test(
      lower
    );
  const hasEasyChoice = msg.includes('?') && (/(или|удобн|ближе|подойд)/i.test(lower) || msg.length >= 35);

  const strengthScore =
    (addressesMoneyOrRoi ? 1 : 0) +
    (addressesTeamOrTime ? 1 : 0) +
    (isVossEmpathy || isCampNoPressure ? 1 : 0) +
    (isSpinDiscovery || hasEasyChoice ? 1 : 0);

  // Реакция по СПИН: клиент открывает реальные цифры своего бизнеса!
  if (isSpinDiscovery && isUnused(scenario.discoveryReply)) {
    return {
      clientReply: scenario.discoveryReply,
      status: 'active',
      ropFeedback:
        'Сильный СПИН-вопрос (Нил Рэкхэм): вместо навязывания решения вы спросили о реальной картине, и клиент сам раскрыл свои цифры и потери.',
      scoreDelta: 15,
    };
  }

  // Реакция на тактическую эмпатию по Крису Воссу
  if (isVossEmpathy && !addressesMoneyOrRoi && isUnused(scenario.empathyReply)) {
    return {
      clientReply: scenario.empathyReply,
      status: 'active',
      ropFeedback:
        'Точное «ярлыкование» по Крису Воссу: вы назвали скрытую эмоцию собеседника, и он перестал защищаться. Теперь предложите безопасный первый микро-шаг.',
      scoreDelta: 15,
    };
  }

  // Реакция на «Право на отказ» по Джиму Кэмпу
  if (isCampNoPressure && !addressesMoneyOrRoi && isUnused(scenario.noPressureReply)) {
    return {
      clientReply: scenario.noPressureReply,
      status: 'active',
      ropFeedback:
        'Отличный приём Джима Кэмпа («Сначала скажите нет»): вы убрали давление и разрешили отказ, поэтому клиент перестал прятаться за тишиной.',
      scoreDelta: 15,
    };
  }

  // Ход 1 (первый сильный заход по делу)
  if (userTurnsSoFar === 0 && strengthScore >= 2 && isUnused(scenario.firstGoodTurnReply)) {
    return {
      clientReply: scenario.firstGoodTurnReply,
      status: 'active',
      ropFeedback: `Хорошее начало (${scenario.methodology}): вы сбили напряжение и не ушли в оправдания. Теперь снимите главный риск из его ответа.`,
      scoreDelta: 15,
    };
  }

  // Проверка закрытия ключевых страхов собственника в истории
  const coveredTeam =
    addressesTeamOrTime ||
    prevManagerTexts.some((t) =>
      /(команд|менеджер|администратор|контрол|времени|нагруз|минут|бер[её]м|сами)/i.test(t)
    );
  const coveredRoi =
    addressesMoneyOrRoi ||
    prevManagerTexts.some((t) =>
      /(окупа|пилот|цифр|лид|смет|этап|тест|конверс|возврат|гарант|базов)/i.test(t)
    );

  const hadFriction =
    prevClientTexts.includes('не люблю') ||
    prevClientTexts.includes('смущает то') ||
    prevClientTexts.includes('клещами вытягивать') ||
    prevClientTexts.includes('в смете был воздух') ||
    prevClientTexts.includes('отгрузками');

  const enoughDepth = userTurnsSoFar >= 1 || prevClientList.length >= 3;

  if (
    enoughDepth &&
    ((!hadFriction && coveredTeam && coveredRoi && strengthScore >= 2) ||
      (userTurnsSoFar >= 2 && (coveredRoi || coveredTeam) && strengthScore >= 2))
  ) {
    return {
      clientReply: scenario.warmReply,
      status: 'warm',
      ropFeedback: `Отличная многоходовка (${scenario.methodology}): вы выдержали темп живого диалога, сняли страхи по бюджету и нагрузке и перевели клиента к конкретному шагу без дожима.`,
      scoreDelta: 25,
    };
  }

  // Если остался страх по команде/времени
  if (strengthScore >= 2 && !coveredTeam && isUnused(scenario.teamFearReply)) {
    return {
      clientReply: scenario.teamFearReply,
      status: 'active',
      ropFeedback:
        'По деньгам клиент вас услышал, но теперь проверяет нагрузку на команду и собственное время. Покажите, что запуск не парализует отдел.',
      scoreDelta: 15,
    };
  }

  // Финальная проверка риска/гарантии перед «warm»
  if (strengthScore >= 2 && isUnused('Тогда последний вопрос перед решением')) {
    return {
      clientReply:
        'Понятно, уже ближе к делу. Тогда последний вопрос перед стартом: если за первую неделю мы не увидим сдвигов в ответах клиентов — на чём мы расходимся?',
      status: 'active',
      ropFeedback:
        'Вы в одном шаге от согласия! Закройте риск («без привязки / стоп в любой момент») и предложите лёгкий выбор «А или Б».',
      scoreDelta: 15,
    };
  }

  // Эскалация при повторяющейся «воде» без повторения фраз
  if (prevClientTexts.includes('второй раз уходите от конкретики')) {
    return {
      clientReply: null,
      status: 'ghosted',
      ropFeedback:
        'Вы несколько раз ответили общими фразами без цифр, сроков и понятного первого шага — собеседник потерял интерес и закрыл чат.',
      scoreDelta: -20,
    };
  }

  const firstVagueLine =
    'Слушайте, пока всё как-то вокруг да около. Если по-простому: что именно вы делаете в первые 5 дней без лишних затрат моего времени и какой там вход?';
  if (isUnused(firstVagueLine) && !prevClientTexts.includes('пылится в папке') && !prevClientTexts.includes('закупки, и сезон')) {
    return {
      clientReply: firstVagueLine,
      status: 'active',
      ropFeedback:
        'Не хватило фактуры: дайте 3 вещи — формат пилота (например, 10 диалогов / 7 дней), минимальное участие команды и лёгкий вопрос.',
      scoreDelta: 0,
    };
  }

  return {
    clientReply:
      'Вы второй раз уходите от конкретики. Мне некогда вытягивать условия: напишите прямо в 2 строчках — формат пилота, срок, бюджет входа и что нужно от моей команды, иначе закрываем вопрос.',
    status: 'active',
    ropFeedback:
      'Терпение клиента на исходе! Прекратите общие формулировки — распишите короткий пилот с понятным сроком, ценой/условием и нулевой нагрузкой на отдел.',
    scoreDelta: -10,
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
