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

  const prevClientList = req.history.filter((m) => m.role === 'client').map((m) => m.text);
  const prevClientTexts = prevClientList.join('\n').toLowerCase();
  const prevManagerTexts = req.history
    .filter((m) => m.role === 'manager')
    .map((m) => m.text.toLowerCase());

  const userTurnsSoFar = Math.max(0, prevManagerTexts.length - 1);

  const hasHardStop =
    /(?:^|[\s,!.?«"])(?:ну\s+что|алло|ау)(?=[\s,!.?»"]|$)|(?:когда\s+оплат|срочно|почему\s+молч|жду\s+ответ|последний\s+шанс|остались\s+вопросы|актуальн)/i.test(
      lower
    );
  const lastClientMsg = [...req.history].reverse().find((m) => m.role === 'client')?.text ?? '';
  const clientAskedQuestion = lastClientMsg.trim().endsWith('?');
  const isShortDirectReply = /^(да|есть|можем|делаем|конечно|ага|угу)[.!]?$/i.test(msg);
  const isTooShortOrBroken = msg.length < 10 && !(clientAskedQuestion && isShortDirectReply);
  const isWallOfText = msg.length > 320;

  if (stopMatches.length > 0 || hasHardStop || isTooShortOrBroken || isWallOfText) {
    let reason = 'Сообщение выглядит как обрывочный или шаблонный пинг без уважения ко времени собственника.';
    if (stopMatches.length > 0) {
      reason = `Фраза ${stopMatches[0].phrase} — жёсткое стоп-слово: предприниматель сразу считывает шаблонный дожим из CRM и закрывает чат.`;
    } else if (/актуальн/i.test(lower)) {
      reason =
        'Слово «актуально» звучит как автоворонка. Собственник не хочет отвечать на дежурные напоминания — заменяйте на вопрос о приоритете.';
    } else if (isTooShortOrBroken) {
      reason =
        'Обрывочное сообщение без смысла и контекста: занятой предприниматель не будет догадываться, что вы имели в виду, и просто закроет переписку.';
    } else if (isWallOfText) {
      reason =
        'Длинная простыня текста: руководитель не читает трактаты в мессенджере между встречами.';
    } else if (hasHardStop) {
      reason =
        'Прямой дожим и давление на чувство вины: предприниматель в ответ просто перестаёт выходить на связь.';
    }

    return {
      clientReply: null,
      status: 'ghosted',
      ropFeedback: reason,
      scoreDelta: -20,
    };
  }

  if (clientAskedQuestion && isShortDirectReply) {
    const alreadySingleWord = prevClientTexts.includes('клещами вытягивать');
    if (alreadySingleWord) {
      return {
        clientReply: null,
        status: 'ghosted',
        ropFeedback:
          'Предприниматель устал вытягивать из вас условия по слову и закрыл чат. Отвечайте сразу фактурой: что входит, сколько стоит, какой результат.',
        scoreDelta: -20,
      };
    }
    return {
      clientReply:
        'Ну так напишите сразу по делу: что конкретно входит в этот вариант, сколько стоит и сколько времени от моей команды потребуется? Не люблю клещами вытягивать.',
      status: 'active',
      ropFeedback:
        'Ответ одним словом («есть» / «да») раздражает занятого собственника: вы заставляете его задавать лишние вопросы. Сразу раскройте суть в 2 предложениях.',
      scoreDelta: -5,
    };
  }

  // Психологические триггеры отторжения (допрос / давление)
  const isBluntPush =
    /(тормоз|меша|боитесь|смуща|сомнени|в\s*ч[её]м\s*(?:дело|причина|проблема)|что\s*(?:не\s+так|остановило)|почему\s+не|чего\s+жд[её]те|вам\s+не\s+нуж|надо\s+брать|качество\s+лучше|мы\s+профессионал)/i.test(
      lower
    );
  if (isBluntPush) {
    const alreadyPushed = prevClientTexts.includes('не люблю') || prevClientTexts.includes('смущает то');
    if (alreadyPushed) {
      return {
        clientReply: null,
        status: 'ghosted',
        ropFeedback:
          'Вы повторно надавили в больную точку вместо того, чтобы услышать скепсис собственника. Диалог закрыт.',
        scoreDelta: -20,
      };
    }
    return {
      clientReply: /смуща/i.test(lower)
        ? 'Смущает то, что 120 тысяч в месяц вы просите с порога, а я пока не вижу ни гарантий окупаемости, ни понимания, кто будет внедрять всё руками — ваши люди или мои менеджеры. Прошлые подрядчики так же красиво заходили.'
        : 'Меня ничего не «тормозит» — просто я не люблю, когда меня дожимают такими вопросами. У нас уже были подрядчики, которые обещали рост за 120 тысяч, а по факту съели время и бюджет. В чём у вас измеримый смысл на первый месяц?',
      status: 'active',
      ropFeedback:
        'Осторожно: вопрос в лоб («что смущает / тормозит») звучит как допрос и включает у собственника защиту. Лучше спокойно признать сомнение по бюджету и предложить компактный первый шаг.',
      scoreDelta: -10,
    };
  }

  const isBareDiscount =
    /(скидк|дешевл|уступим|подвинемся|акци[яю])/i.test(lower) &&
    !/(пилот|этап|убрав|сократ)/i.test(lower);
  if (isBareDiscount && !prevClientTexts.includes('воздух')) {
    return {
      clientReply:
        'Когда подрядчик сходу предлагает скидку, у меня ощущение, что изначально в смете был воздух. Мне не скидка на 10% нужна, а понимание: как эти затраты отобьются и что я получу уже в первые 2 недели?',
      status: 'active',
      ropFeedback:
        'Предприниматель не покупает «дешевле», он покупает предсказуемую окупаемость. Вместо голой скидки покажите усечённый первый этап или точку окупаемости.',
      scoreDelta: -5,
    };
  }

  const isPrematureCall =
    /(созвон|поговорим\s+голосом|наберу|звонок|встреч)/i.test(lower) &&
    userTurnsSoFar === 0 &&
    !prevClientTexts.includes('отгрузками');
  if (isPrematureCall) {
    return {
      clientReply:
        'На созвоны по полчаса у меня времени нет — между отгрузками и планёрками проще здесь прочитать. Напишите в 2 строчках: какой минимальный тест возможен и какая от меня потребуется вовлечённость?',
      status: 'active',
      ropFeedback:
        'Время собственника дороже денег: тащить на созвон до того, как в переписке возник интерес, — частая ошибка. Дайте суть в тексте, а созвон оставьте на финал.',
      scoreDelta: 0,
    };
  }

  // Точечные живые реакции на конкретные слова менеджера (чтобы не было шаблонной глухоты)
  if (
    /(аналитик|аудит|диагностик|изуч\w*\s+бизнес)/i.test(lower) &&
    !/(пилот|недел|дн|%|\d+)/i.test(lower) &&
    !prevClientTexts.includes('пылится в папке')
  ) {
    return {
      clientReply:
        '«Аналитика бизнеса» звучит красиво, но обычно это месяц переписок, куча таблиц от меня и отчёт на 40 слайдов, который потом пылится в папке. Сколько моих часов это заберёт и что изменится в заявках уже через неделю?',
      status: 'active',
      ropFeedback:
        'Собственник настороженно относится к словам «аналитика» и «аудит» — для него это синоним долгой возни. Сразу конкретизируйте: сколько дней, без отрыва от работы и какой прикладной результат.',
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
        '«Рост прибыли» мне каждые вторые подрядчики обещают 🙂 На прибыль влияют и закупки, и сезон. За какую конкретную цифру вы отвечаете руками — за возврат зависших лидов, конверсию или скорость ответа?',
      status: 'active',
      ropFeedback:
        'Слишком общо: предприниматель не верит абстрактным обещаниям про прибыль. Приземлите эффект в одну управляемую метрику — например, реанимация молчащей базы или рост ответа.',
      scoreDelta: 0,
    };
  }

  // Анализ глубины аргументации менеджера
  const addressesMoneyOrRoi =
    /(окупа|бюджет|сумм|цифр|марж|лид|заявк|конверс|выруч|прибыл|пилот|этап|минимум|недел|тест|расч[её]т|смет|бесплат|гарант|\d+\s*(?:%|дн|нед|тыс|₽|руб))/i.test(
      lower
    );
  const addressesTeamOrTime =
    /(команд|менеджер|сотрудник|обуч|контрол|времени|нагруз|саботаж|за\s+вас|на\s+себя|бер[её]м|под\s+ключ|роп|внедрен|минут|часов|без\s+вашего)/i.test(
      lower
    );
  const addressesEmpathyOrExit =
    /(понимаю|не\s+в\s+приоритете|пауза|без\s+обязательств|не\s+отвлека|если\s+задача|нормально|справедливо|согласен|честно)/i.test(
      lower
    );
  const addressesCrmOrChat =
    /(crm|срм|амо|битрикс|ваззап|wazzup|телеграм|max|переписк|чат|прайс|диалог)/i.test(lower);
  const hasEasyQuestion = msg.includes('?');

  const strengthScore =
    (addressesMoneyOrRoi ? 1 : 0) +
    (addressesTeamOrTime ? 1 : 0) +
    (addressesEmpathyOrExit ? 1 : 0) +
    (hasEasyQuestion ? 1 : 0);

  if (addressesCrmOrChat && !addressesTeamOrTime && !prevClientTexts.includes('бардак')) {
    return {
      clientReply:
        'Вот с переписками у нас реально бардак — менеджеры скидывают цену и забывают про клиента. Но заставить их работать по-новому та ещё головная боль. Вы сами всё настраиваете и ведёте, или это опять на меня свалится?',
      status: 'active',
      ropFeedback:
        'Попали в реальную боль отдела продаж! Собственник уже вовлёкся — теперь покажите, как снимаете нагрузку с него и команды на старте.',
      scoreDelta: 15,
    };
  }

  // Ход 1 (первый содержательный ответ стажера) — предприниматель НИКОГДА не теплеет мгновенно, он проверяет!
  if (userTurnsSoFar === 0 && strengthScore >= 2) {
    if (req.scenarioId === 'price_shock') {
      return {
        clientReply: addressesTeamOrTime
          ? 'Хорошо, по вовлечённости команды звучит трезво. Но у меня главный стопор по деньгам: что конкретно мы тестируем в первые 2 недели и по каким цифрам я пойму, что это не очередной слив?'
          : 'Ок, такой заход уже ближе к делу, без воды. Но прошлые ребята всё настроили красиво, а мои менеджеры по-старому звонят и забывают про CRM. Кто будет контролировать их работу, чтобы это не легло на меня?',
        status: 'active',
        ropFeedback:
          'Хорошее начало: вы не оправдывались за цену и сбили напряжение. Но предприниматель ещё не доверяет — теперь снимите его главный страх про контроль результата или саботаж отдела.',
        scoreDelta: 15,
      };
    }

    if (req.scenarioId === 'kp_ghost') {
      return {
        clientReply:
          'Да, без лишнего дожима реально проще ответить. КП я пробежал глазами, но сейчас в компании и так три задачи горят — боюсь, отдел просто забьёт на новую систему. Насколько это вообще грузит людей в первую неделю?',
        status: 'active',
        ropFeedback:
          'Вы вернули клиента в диалог! Теперь он проверяет риск перегруза команды. Ответьте коротко, сколько минут в день это займёт у менеджеров и что вы берёте на себя.',
        scoreDelta: 15,
      };
    }

    return {
      clientReply:
        'Логично звучит, но те ребята просят на 30% меньше и обещают то же самое. За счёт чего ваша схема отобьёт эту разницу уже в первый месяц, а не на бумаге?',
      status: 'active',
      ropFeedback:
        'Удачный заход без спора с конкурентом. Предприниматель включился в сравнение экономики — покажите конкретную точку, где дешёвый подрядчик обходится дороже.',
      scoreDelta: 15,
    };
  }

  // Ход 2+: Проверяем, действительно ли менеджер закрыл страхи собственника в этом диалоге
  const coveredTeam =
    addressesTeamOrTime ||
    prevManagerTexts.some((t) => /(команд|менеджер|контрол|времени|нагруз|минут|бер[её]м)/i.test(t));
  const coveredRoi =
    addressesMoneyOrRoi ||
    prevManagerTexts.some((t) => /(окупа|пилот|цифр|лид|смет|этап|тест|конверс)/i.test(t));

  const hadFriction =
    prevClientTexts.includes('не «тормозит»') ||
    prevClientTexts.includes('смущает то') ||
    prevClientTexts.includes('клещами вытягивать') ||
    prevClientTexts.includes('воздух') ||
    prevClientTexts.includes('отгрузками');

  if (
    (!hadFriction && coveredTeam && coveredRoi && strengthScore >= 2) ||
    (userTurnsSoFar >= 2 && coveredTeam && coveredRoi && strengthScore >= 2)
  ) {
    const warmReplies: Record<string, string> = {
      price_shock:
        'Вот это уже предметный разговор. Скиньте сюда короткий план пилота на 1 неделю — сколько стоит вход и что делаем в первые 3 дня. Вечером посмотрю и выделим 15 минут с РОПом.',
      kp_ghost:
        'Принято, если основную рутину берёте на себя и отдел не встанет — давайте пробовать. Пришлите условия старта по первому этапу, завтра утром дам фидбек.',
      competitor:
        'Разумно, на доплатах и потерянных лидах разница действительно съедается за неделю. Давайте сравним вашу смету первого этапа на цифрах — скидывайте расчёт сюда.',
    };
    return {
      clientReply:
        warmReplies[req.scenarioId] ??
        'Ок, такая логика мне близка — без лишней воды и с понятным контролем результата. Присылайте короткий план первого шага.',
      status: 'warm',
      ropFeedback:
        'Отличная многоходовка: вы выдержали паузы, сняли страх потери денег и времени собственника и перевели диалог в конкретный пилот без дожима.',
      scoreDelta: 25,
    };
  }

  if (strengthScore >= 2) {
    if (!coveredTeam && !prevClientTexts.includes('в мыле')) {
      return {
        clientReply:
          'По деньгам и формату уже адекватнее. Остаётся один момент: мои менеджеры и так в мыле, сколько минут в день от них и от меня потребуется на старте, чтобы продажи не просели?',
        status: 'active',
        ropFeedback:
          'Вы уже близки к согласию! Собственник проверяет нагрузку на команду — покажите, что запуск не парализует отдел.',
        scoreDelta: 15,
      };
    }
    if (!prevClientTexts.includes('тестовый период')) {
      return {
        clientReply:
          'С командой понятно, спасибо. Тогда последний вопрос перед решением: если за тестовый период ответов или сделок больше не станет — что мы с этим делаем?',
        status: 'active',
        ropFeedback:
          'Отлично, остался финальный барьер — гарантия/условие выхода из теста. Ответьте честно и предложите лёгкий следующий шаг.',
        scoreDelta: 15,
      };
    }
  }

  // Эскалация на повторяющуюся «воду» без конкретики (никогда не повторяем одну и ту же фразу!)
  if (prevClientTexts.includes('второй раз уходите от конкретики')) {
    return {
      clientReply: null,
      status: 'ghosted',
      ropFeedback:
        'Вы трижды ответили общими фразами без цифр, сроков и понятного первого шага — предприниматель потерял интерес и закрыл чат.',
      scoreDelta: -20,
    };
  }

  if (
    prevClientTexts.includes('вокруг да около') ||
    prevClientTexts.includes('пылится в папке') ||
    prevClientTexts.includes('закупки, и сезон')
  ) {
    return {
      clientReply:
        'Вы второй раз уходите от конкретики. Мне некогда вытягивать условия: напишите прямо в 2 строчках — формат пилота, срок, цена входа и что требуется от моих людей, иначе закрываем вопрос.',
      status: 'active',
      ropFeedback:
        'Внимание: терпение собственника на исходе! Не пишите общих слов — дайте 3 конкретные вещи (срок теста, бюджет входа, минимум участия команды) и один вопрос.',
      scoreDelta: -10,
    };
  }

  return {
    clientReply:
      'Слушайте, пока всё как-то вокруг да около. Если по-простому: что именно вы предлагаете сделать на первой неделе без лишних затрат моего времени и какая там цена?',
    status: 'active',
    ropFeedback:
      'Не хватило фактуры: предприниматель мыслит рисками, сроками и деньгами. Предложите конкретный короткий шаг (пилот на неделю / разбор 10 чатов) и лёгкий выбор.',
    scoreDelta: 0,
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
