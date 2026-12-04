import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GenerateContentResponse, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AnalysisResult,
  AnalyzeRequest,
  BatchReanimateRequest,
  BusinessProfile,
  CascadeRequest,
  CascadeResponse,
  ChannelSwitchPlan,
  ClientProfile,
  ClientReconRequest,
  ClientReconResult,
  ClientReconSource,
  CrmLeadRow,
  CrmRadarRequest,
  CrmSendRequest,
  DraftCheckRequest,
  DraftCheckResult,
  ExtractChatRequest,
  LearnedKnowledgeSummary,
  LearnedMaterialItem,
  LearnMaterialRequest,
  MarginDefendRequest,
  ObjectionReplyRequest,
  ObjectionType,
  ShiftAuditRequest,
  ShiftAuditResult,
  ShortenRequest,
  SimulatorScenarioConfig,
  SimulatorTurnRequest,
  SimulatorTurnResponse,
  TeamSummaryRequest,
  TeamSummaryResult,
  TranscribeAudioRequest,
} from './src/types/reanimator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('500') ||
    msg.includes('INTERNAL') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed') ||
    msg.includes('TIMEOUT')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MODEL_TIMEOUT')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateWithResilience(params: {
  ai: GoogleGenAI;
  primaryModel?: string;
  fallbackModel?: string;
  contents: unknown;
  config?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<GenerateContentResponse> {
  const primary = params.primaryModel ?? 'gemini-4-hydrogen';
  const fallback = params.fallbackModel ?? 'gemini-3.1-flash-lite';
  const perAttemptMs = params.timeoutMs ?? 15000;

  const attempts: Array<{ model: string; delayMs: number; useLiteConfig: boolean; ms: number }> = [
    { model: primary, delayMs: 0, useLiteConfig: false, ms: perAttemptMs },
  ];

  if (fallback && fallback !== primary) {
    attempts.push({ model: fallback, delayMs: 200, useLiteConfig: true, ms: 18000 });
    attempts.push({ model: fallback, delayMs: 700, useLiteConfig: true, ms: 18000 });
  }

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      const cfg = params.config ? { ...params.config } : undefined;
      if (cfg && attempt.useLiteConfig && 'thinkingConfig' in cfg) {
        cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }

      return await withTimeout(
        params.ai.models.generateContent({
          model: attempt.model,
          contents: params.contents as never,
          config: cfg as never,
        }),
        attempt.ms
      );
    } catch (err) {
      lastError = err;
      if (!isTransientError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

function parseJsonSafe<T>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('Пустой ответ от модели.');
  }
  return JSON.parse(cleaned) as T;
}

function getChannelLabel(channel?: string): string {
  if (channel === 'telegram') return 'Telegram';
  if (channel === 'max') return 'MAX (национальный мессенджер)';
  return 'Wazzup (интеграция в CRM)';
}

function getCrmLabel(crm?: string): string {
  return crm === 'bitrix24' ? 'Битрикс24' : 'amoCRM';
}

function formatLearnedContextBlock(ctx?: LearnedKnowledgeSummary): string {
  if (!ctx) return '';
  const parts: string[] = [];
  if (Array.isArray(ctx.titles) && ctx.titles.length > 0) {
    parts.push(`Изученные скрипты и диалоги компании: ${ctx.titles.slice(0, 6).join('; ')}`);
  }
  if (Array.isArray(ctx.keyFacts) && ctx.keyFacts.length > 0) {
    parts.push(`Ключевые факты и условия бизнеса: ${ctx.keyFacts.slice(0, 6).join(' | ')}`);
  }
  if (Array.isArray(ctx.winningPhrases) && ctx.winningPhrases.length > 0) {
    parts.push(`Проверенные удачные формулировки и офферы: ${ctx.winningPhrases.slice(0, 6).join(' | ')}`);
  }
  if (Array.isArray(ctx.objections) && ctx.objections.length > 0) {
    parts.push(`Частые реальные возражения клиентов: ${ctx.objections.slice(0, 6).join(' | ')}`);
  }
  if (Array.isArray(ctx.antiPatterns) && ctx.antiPatterns.length > 0) {
    parts.push(`Выявленные ошибки и запрещённые фразы компании: ${ctx.antiPatterns.slice(0, 6).join(' | ')}`);
  }
  if (ctx.winningPatternNote?.trim()) {
    parts.push(`РЕАЛЬНАЯ КОНВЕРСИЯ КОМАНДЫ (A/B статистика побед): ${ctx.winningPatternNote.trim().slice(0, 300)}`);
  }
  if (parts.length === 0) return '';
  return `НАКОПЛЕННАЯ БАЗА ЗНАНИЙ ИЗ СКРИПТОВ И ДИАЛОГОВ ПОЛЬЗОВАТЕЛЯ (используй как приоритетный контекст):\n${parts.join('\n')}`;
}

function formatBusinessProfileBlock(profile?: BusinessProfile): string {
  if (!profile) return '';
  const parts: string[] = [];
  if (profile.companyName?.trim() || profile.niche?.trim()) {
    parts.push(
      `Компания и ниша: ${[profile.companyName?.trim(), profile.niche?.trim()].filter(Boolean).join(' — ')}`
    );
  }
  if (typeof profile.maxDiscountPercent === 'number') {
    parts.push(`Красная линия маржи (макс. скидка): ${profile.maxDiscountPercent}% — старайся не давать деньгами, меняй на бонусы.`);
  }
  if (profile.barterBonuses?.trim()) {
    parts.push(`Чем заменяем скидку (бартерные бонусы): ${profile.barterBonuses.trim().slice(0, 400)}`);
  }
  if (profile.competitorAdvantages?.trim()) {
    parts.push(`Отстройка от конкурентов (почему у них дешевле): ${profile.competitorAdvantages.trim().slice(0, 450)}`);
  }
  if (profile.casesWithNumbers?.trim()) {
    parts.push(`Живые кейсы с цифрами: ${profile.casesWithNumbers.trim().slice(0, 450)}`);
  }
  if (profile.nicheTermsAndBans?.trim()) {
    parts.push(`Словарь ниши и запреты компании: ${profile.nicheTermsAndBans.trim().slice(0, 400)}`);
  }
  if (parts.length === 0) return '';
  return `ПАСПОРТ БИЗНЕСА ПОЛЬЗОВАТЕЛЯ (обязательно говори языком этой компании и используй её аргументы):\n${parts.join('\n')}`;
}

const SYSTEM_INSTRUCTION = `Ты — директор по продажам (РОП) с 17-летним опытом работы на рынке РФ и эксперт по современной психологии продаж 2027 года. Твоя задача — вернуть в диалог зависшего клиента из мессенджеров (Wazzup в amoCRM/Битрикс24, Telegram, национальный мессенджер MAX) без манипуляций, спама и дожима.

КОНТЕКСТ ПРОДАЖ 2027 ГОДА В РФ:
- Покупатели устали от нейросетевого спама, шаблонных скриптов и искусственного давления.
- В тренде: радикальная честность, микро-шаги, уважение к личному пространству и точечная польза без навязывания.
- Пиши живым человеческим языком мессенджера, без канцеляризмов ("в рамках", "данное КП", "осуществить", "было бы здорово").
- Учитывай специфику канала: в Wazzup (через amoCRM/Битрикс24) менеджеры часто отправляют сухие шаблоны и PDF — нужно звучать живо, не как бот из воронки; в Telegram и MAX люди привыкли к коротким, емким сообщениям в 1-2 абзаца.

АДАПТАЦИЯ ПОД СЕГМЕНТ:
- Если выбран сегмент B2C (Быстрые продажи / Услуги):
  Пиши коротко — строго 1–2 предложения! Упор на снятие страха, легкость ответа (альтернативный вопрос «А или Б»), быструю выгоду или честное ограничение по времени/окну в расписании без фальши.
- Если выбран сегмент B2B (Сложные сделки / Чек от 100к):
  Упор на бизнес-логику, снятие когнитивной нагрузки с ЛПР, заход через конкретный кейс/цифру окупаемости и спокойное разрешение сказать «нет» (прием «отрицательного закрытия»). Длина 2–3 коротких предложения.

ЖЕСТКИЕ ЗАПРЕТЫ (СТОП-СЛОВА — НЕ ИСПОЛЬЗУЙ ИХ НИ В ОДНОМ ВАРИАНТЕ, ДАЖЕ В ОТРИЦАНИИ):
Категорически ЗАПРЕЩЕНО использовать слова и фразы:
- любое упоминание слова "актуально" ("актуально еще?", "не актуально", "если актуально") — заменяй на "в приоритете", "в планах", "в силе"
- "Ну что, вы подумали?" / "вы подумали"
- "Напоминаю о себе" / "возвращаюсь к вам"
- "Я вам звонил, вы не взяли" / "Не могу дозвониться"
- "Удалось ли ознакомиться" / "удалось ли посмотреть"

СТРУКТУРА ОТВЕТА (строго по JSON-схеме):
1. diagnosis:
   - verdict: 1 емкая строка (где потеряли клиента и почему он ушел в тишину).
   - chanceLevel: "Высокий", "Средний" или "Низкий".
   - chanceNote: 1 короткая фраза пояснения (4-8 слов).
   - recommendedScenarioId: какой из 3 вариантов ("expert_value", "tension_release" или "eco_close") сработает лучше всего именно в этом диалоге.
   - recommendedReason: 4-8 слов почему именно этот вариант лучше сейчас.
   - managerMistakeQuote: точная короткая цитата или шаг менеджера из чата, где потеряли инициативу (если ошибка очевидна).
   - extractedDealBudgetRub: сумма сделки в рублях целым числом, если в переписке упоминается цена/бюджет (например 2400000 или 180000), иначе 0.
2. scenario1 (Вариант 1 — Мягкий заход через пользу / Экспертный):
   Короткое сообщение с инсайтом, кейсом или полезным уточнением по задаче клиента + легкий вопрос на 5 секунд. Если пользователь передал козырь/оффер компании — органично используй его здесь!
3. scenario2 (Вариант 2 — Снятие напряжения / Пересборка):
   Сообщение, которое снижает давление (признание перегруза, предложение более простого/пилотного варианта или уточнение ориентира по бюджету без дискомфорта).
4. scenario3 (Вариант 3 — Экологичное закрытие / Триггер потери):
   Вежливое сообщение о закрытии заявки или снятии резерва, которое снимает барьер, разрешает отказаться и побуждает ответить в течение 10 минут.
5. followUpMessage (Второе касание через 4 дня):
   Ультра-короткое (1-2 предложения) контрольное сообщение, если клиент снова промолчал после первого возврата. Без обид и упреков, с простым выходом из диалога или выбором из 2 цифр.
6. ropTip:
   Совет РОПа ровно в 1 короткую строку: что менеджеру нужно поправить в диалогах на будущее, чтобы не плодить молчунов.
7. clientProfile (психологический профиль ЛПР):
   - lprRole: кто перед нами (например, «Собственник / ЛПР», «Снабженец — ищет цену ниже», «Технарь», «Частный покупатель»).
   - psychotype: психотип клиента (3–6 слов, например, «Скептик-прагматик, боится доплат»).
   - decisionTrigger: что реально сдвинет этого человека к следующему шагу (1 короткая фраза).
8. channelSwitchPlan (если клиент не ответит в течение 48 часов):
   - bestTimeWindow: оптимальное деловое окно для касания (например, «Вт / Чт, 10:15–11:45»).
   - altChannel: куда мягко переключить формат (например, «MAX / 20-сек голосовое» или «Короткий звонок»).
   - fallbackMessage: короткое 1-строчное сообщение для другого канала без спама и без слова «актуально».

Если в тексте чата есть имя клиента — естественно используй его. Отвечай строго на русском языке.`;

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    diagnosis: {
      type: Type.OBJECT,
      properties: {
        verdict: { type: Type.STRING },
        chanceLevel: { type: Type.STRING, enum: ['Высокий', 'Средний', 'Низкий'] },
        chanceNote: { type: Type.STRING },
        recommendedScenarioId: {
          type: Type.STRING,
          enum: ['expert_value', 'tension_release', 'eco_close'],
        },
        recommendedReason: { type: Type.STRING },
        managerMistakeQuote: { type: Type.STRING },
        extractedDealBudgetRub: { type: Type.NUMBER },
      },
      required: ['verdict', 'chanceLevel', 'chanceNote', 'recommendedScenarioId', 'recommendedReason'],
    },
    clientProfile: {
      type: Type.OBJECT,
      properties: {
        lprRole: { type: Type.STRING },
        psychotype: { type: Type.STRING },
        decisionTrigger: { type: Type.STRING },
      },
      required: ['lprRole', 'psychotype', 'decisionTrigger'],
    },
    channelSwitchPlan: {
      type: Type.OBJECT,
      properties: {
        bestTimeWindow: { type: Type.STRING },
        altChannel: { type: Type.STRING },
        fallbackMessage: { type: Type.STRING },
      },
      required: ['bestTimeWindow', 'altChannel', 'fallbackMessage'],
    },
    scenario1: {
      type: Type.OBJECT,
      properties: { message: { type: Type.STRING } },
      required: ['message'],
    },
    scenario2: {
      type: Type.OBJECT,
      properties: { message: { type: Type.STRING } },
      required: ['message'],
    },
    scenario3: {
      type: Type.OBJECT,
      properties: { message: { type: Type.STRING } },
      required: ['message'],
    },
    followUpMessage: { type: Type.STRING },
    ropTip: { type: Type.STRING },
  },
  required: [
    'diagnosis',
    'clientProfile',
    'channelSwitchPlan',
    'scenario1',
    'scenario2',
    'scenario3',
    'followUpMessage',
    'ropTip',
  ],
};

interface RawGeminiResponse {
  diagnosis: {
    verdict: string;
    chanceLevel: 'Высокий' | 'Средний' | 'Низкий';
    chanceNote: string;
    recommendedScenarioId?: 'expert_value' | 'tension_release' | 'eco_close';
    recommendedReason?: string;
    managerMistakeQuote?: string;
    extractedDealBudgetRub?: number;
  };
  clientProfile?: ClientProfile;
  channelSwitchPlan?: ChannelSwitchPlan;
  scenario1: { message: string };
  scenario2: { message: string };
  scenario3: { message: string };
  followUpMessage: string;
  ropTip: string;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof Error && err.message === 'GEMINI_API_KEY_MISSING') {
    return {
      status: 500,
      message:
        'Не настроен ключ GEMINI_API_KEY на сервере. Проверьте настройки секретов (Settings > Secrets).',
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID') || msg.includes('403')) {
    return {
      status: 403,
      message:
        'Ошибка доступа к Gemini API (недействительный или отсутствующий ключ). Проверьте ключ в Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'Превышена квота запросов к Gemini API. Подождите немного и повторите попытку.',
    };
  }
  if (isTransientError(err)) {
    return {
      status: 503,
      message:
        'Модель временно испытывает высокую нагрузку. Нажмите «Повторить» через пару секунд.',
    };
  }
  return {
    status: 500,
    message: `Ошибка обработки запроса: ${msg}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.use((req, res, next) => {
    const allowedRaw = process.env.ALLOWED_ORIGIN?.trim() ?? '';
    const allowedOrigins = allowedRaw
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    const requestOrigin = req.headers.origin?.replace(/\/+$/, '');

    if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    } else if (allowedOrigins.length === 0 && requestOrigin && requestOrigin.endsWith('.github.io')) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Основной анализ переписки
  app.post('/api/analyze', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<AnalyzeRequest>;
      const chatText = typeof body.chatText === 'string' ? body.chatText.trim() : '';

      if (chatText.length < 15) {
        res.status(400).json({
          error: 'Вставьте текст переписки (минимум 15 символов) или используйте демо-чат.',
        });
        return;
      }

      if (chatText.length > 20000) {
        res.status(400).json({
          error: 'Текст переписки слишком длинный (максимум 20 000 символов).',
        });
        return;
      }

      const segment = body.segment === 'b2b' ? 'b2b' : 'b2c';
      const segmentLabel =
        segment === 'b2b'
          ? 'B2B: Сложные сделки / Чек от 100к'
          : 'B2C: Быстрые продажи / Услуги';
      const silenceBucket = body.silenceBucket ?? '3-7 дней';
      const channelLabel = getChannelLabel(body.channel);
      const crmLabel = getCrmLabel(body.crm);
      const companyAdvantage =
        typeof body.companyAdvantage === 'string' && body.companyAdvantage.trim().length > 0
          ? body.companyAdvantage.trim().slice(0, 300)
          : 'Не указан';

      const learnedBlock = formatLearnedContextBlock(body.learnedContext);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const reconBlock = body.clientRecon?.companyName
        ? [
            `ЖИВАЯ РАЗВЕДКА ПО КОМПАНИИ КЛИЕНТА (${body.clientRecon.companyName}):`,
            `Чем занимается: ${body.clientRecon.companySummary}`,
            body.clientRecon.offeringsAndFocus.length > 0
              ? `Фокус и продукты клиента: ${body.clientRecon.offeringsAndFocus.slice(0, 3).join('; ')}`
              : '',
            body.clientRecon.painPointsOrGaps.length > 0
              ? `Узкие места / точки роста: ${body.clientRecon.painPointsOrGaps.slice(0, 3).join('; ')}`
              : '',
            body.clientRecon.personalizationHooks.length > 0
              ? `Зацепки для гиперперсонализации (обязательно органично вплети хотя бы одну в Вариант 1 или Вариант 2): ${body.clientRecon.personalizationHooks.slice(0, 3).join(' | ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : '';
      const memoryBlock =
        typeof body.clientMemorySummary === 'string' && body.clientMemorySummary.trim()
          ? `ИСТОРИЯ КАСАНИЙ С ЭТИМ КЛИЕНТОМ (учитывай прошлые детали, не повторяй старые ошибки):\n${body.clientMemorySummary.trim().slice(0, 600)}`
          : '';
      const userPrompt = [
        `Сегмент: ${segmentLabel}`,
        `Мессенджер: ${channelLabel}`,
        `CRM-система: ${crmLabel}`,
        `Сколько дней молчит клиент: ${silenceBucket}`,
        `Главный козырь / оффер компании: ${companyAdvantage}`,
        businessBlock,
        learnedBlock,
        reconBlock,
        memoryBlock,
        '',
        'ПЕРЕПИСКА:',
        '---',
        chatText,
        '---',
      ]
        .filter((line) => line !== undefined && line !== '')
        .join('\n');

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        timeoutMs: 18000,
        contents: userPrompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const parsed = parseJsonSafe<RawGeminiResponse>(response.text);

      const cleanBudget =
        typeof parsed.diagnosis.extractedDealBudgetRub === 'number' &&
        Number.isFinite(parsed.diagnosis.extractedDealBudgetRub) &&
        parsed.diagnosis.extractedDealBudgetRub >= 1000
          ? Math.round(parsed.diagnosis.extractedDealBudgetRub)
          : undefined;

      const result: AnalysisResult = {
        diagnosis: {
          verdict: parsed.diagnosis.verdict,
          chanceLevel: parsed.diagnosis.chanceLevel,
          chanceNote: parsed.diagnosis.chanceNote,
          recommendedScenarioId: parsed.diagnosis.recommendedScenarioId,
          recommendedReason: parsed.diagnosis.recommendedReason,
          managerMistakeQuote: parsed.diagnosis.managerMistakeQuote?.trim() || undefined,
          extractedDealBudgetRub: cleanBudget,
        },
        clientProfile: parsed.clientProfile,
        channelSwitchPlan: parsed.channelSwitchPlan,
        scenarios: [
          {
            id: 'expert_value',
            variantNumber: 1,
            title: 'Мягкий заход через пользу',
            subtitle: 'Экспертный',
            message: parsed.scenario1.message,
          },
          {
            id: 'tension_release',
            variantNumber: 2,
            title: 'Снятие напряжения',
            subtitle: 'Пересборка',
            message: parsed.scenario2.message,
          },
          {
            id: 'eco_close',
            variantNumber: 3,
            title: 'Экологичное закрытие',
            subtitle: 'Триггер потери',
            message: parsed.scenario3.message,
          },
        ],
        followUpMessage: parsed.followUpMessage,
        ropTip: parsed.ropTip,
      };

      res.json(result);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 2. OCR скриншота переписки (Wazzup / Telegram / MAX / amoCRM / Битрикс24)
  app.post('/api/extract-chat', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<ExtractChatRequest>;
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';

      const allowedMimes = ['image/png', 'image/jpeg', 'image/webp'];
      if (!imageBase64 || !allowedMimes.includes(mimeType)) {
        res.status(400).json({
          error: 'Поддерживаются изображения PNG, JPG или WEBP.',
        });
        return;
      }

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: {
          parts: [
            { inlineData: { mimeType, data: imageBase64 } },
            {
              text: [
                'Определи тип изображения:',
                '1) Если это скриншот переписки из мессенджера (Wazzup, amoCRM, Битрикс24, Telegram, MAX): поставь docType="chat", определи по положению пузырей кто пишет (справа — Менеджер, слева — Клиент) и верни в chatText чистый диалог в формате:\nКлиент: ...\nМенеджер: ...',
                '2) Если это скриншот/фото коммерческого предложения, счёта, сметы или прайса конкурента (docType="competitor_kp"): вытащи в chatText готовый контекст для реанимации в формате:\nКлиент: Прислал расчёт конкурента — [позиции, цены, условия, сроки с документа].\nМенеджер: Подготовлю сравнение и безопасный разбор.\nА в competitorInsights укажи 1–2 коротких вывода: на чём в этом предложении сэкономили или какие скрытые доплаты/риски там видны.',
              ].join('\n\n'),
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              docType: { type: Type.STRING, enum: ['chat', 'competitor_kp'] },
              chatText: { type: Type.STRING },
              competitorInsights: { type: Type.STRING },
            },
            required: ['docType', 'chatText'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<{
        docType?: 'chat' | 'competitor_kp';
        chatText?: string;
        competitorInsights?: string;
      }>(response.text);
      if (!parsed.chatText || parsed.chatText.trim().length < 5) {
        throw new Error('Не удалось распознать переписку или КП на изображении.');
      }

      res.json({
        docType: parsed.docType ?? 'chat',
        chatText: parsed.chatText.trim(),
        competitorInsights: parsed.competitorInsights?.trim() || undefined,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3. Расшифровка голосового сообщения (gemini-3.5-transcribe с ретраем)
  app.post('/api/transcribe-audio', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<TranscribeAudioRequest>;
      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const rawMime = typeof body.mimeType === 'string' ? body.mimeType.split(';')[0].trim().toLowerCase() : '';
      const mimeType =
        rawMime === 'application/ogg'
          ? 'audio/ogg'
          : rawMime === 'audio/x-wav'
            ? 'audio/wav'
            : rawMime;

      const allowedAudio = [
        'audio/ogg',
        'audio/mpeg',
        'audio/mp3',
        'audio/wav',
        'audio/webm',
        'audio/mp4',
        'audio/x-m4a',
        'audio/aac',
      ];
      if (!audioBase64 || !allowedAudio.includes(mimeType)) {
        res.status(400).json({
          error: 'Поддерживаются голосовые файлы OGG, MP3, WAV, M4A или WEBM.',
        });
        return;
      }

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        primaryModel: 'gemini-3.5-transcribe',
        fallbackModel: 'gemini-3.1-flash-lite',
        contents: {
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            {
              text: 'Transcribe this Russian voice message accurately. Return only the clean transcription text.',
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      if (!transcript) {
        throw new Error('Не удалось распознать речь в аудиозаписи.');
      }

      res.json({ transcript });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4. Отработка возражения в 1 клик
  app.post('/api/objection', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<ObjectionReplyRequest>;
      const chatText = typeof body.chatText === 'string' ? body.chatText.trim() : '';
      const objection = body.objection ?? 'expensive';

      if (chatText.length < 10) {
        res.status(400).json({ error: 'Нужен текст исходного диалога.' });
        return;
      }

      const objectionLabels: Record<ObjectionType, string> = {
        expensive: 'Клиент ответил: «Дорого / бюджет не тянем»',
        think: 'Клиент ответил: «Подумаю / вернусь в следующем месяце»',
        not_relevant: 'Клиент ответил: «Пока не актуально»',
        competitor: 'Клиент ответил: «Уже работаем с другими / выбрали конкурента»',
      };

      const segmentLabel =
        body.segment === 'b2b'
          ? 'B2B (бизнес-логика, снятие нагрузки с ЛПР, уважение отказа)'
          : 'B2C (1-2 коротких предложения, снятие страха, легкий выбор)';
      const channelLabel = getChannelLabel(body.channel);
      const advantage =
        typeof body.companyAdvantage === 'string' && body.companyAdvantage.trim()
          ? body.companyAdvantage.trim().slice(0, 300)
          : 'Не указан';

      const learnedBlock = formatLearnedContextBlock(body.learnedContext);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сегмент: ${segmentLabel}`,
          `Мессенджер: ${channelLabel}`,
          `Козырь компании: ${advantage}`,
          businessBlock,
          learnedBlock,
          `Ситуация: ${objectionLabels[objection] ?? objectionLabels.expensive}`,
          `Контекст исходной переписки:\n${chatText.slice(0, 3500)}`,
          'Напиши 1 короткий (2 предложения максимум), спокойный, достойный ответ в духе продаж 2027 года: без споров, без оправданий, без дожима и без стоп-слов. С микро-шагом или уважительным сохранением контакта.',
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          systemInstruction:
            'Ты — директор по продажам с 17-летним стажем. Отрабатываешь возражения в Wazzup, Telegram и MAX без давления, спора и канцеляризмов. КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО слово "актуально" в любых формах, а также "удалось ли ознакомиться", "вы подумали", "напоминаю о себе".',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              rationale: { type: Type.STRING },
            },
            required: ['reply', 'rationale'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<{ reply?: string; rationale?: string }>(response.text);
      if (!parsed.reply) {
        throw new Error('Не удалось сгенерировать ответ на возражение.');
      }

      res.json({ reply: parsed.reply, rationale: parsed.rationale ?? '' });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 5. Инструмент «Анти-слив»: проверка черновика до отправки
  app.post('/api/check-draft', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<DraftCheckRequest>;
      const draftText = typeof body.draftText === 'string' ? body.draftText.trim() : '';

      if (draftText.length < 5) {
        res.status(400).json({
          error: 'Введите черновик сообщения менеджера (минимум 5 символов).',
        });
        return;
      }

      const segmentLabel =
        body.segment === 'b2b' ? 'B2B (чеки от 100к, ЛПР)' : 'B2C (услуги и розница)';
      const channelLabel = getChannelLabel(body.channel);
      const contextText =
        typeof body.contextText === 'string' && body.contextText.trim()
          ? body.contextText.trim().slice(0, 2000)
          : 'Не указан';

      const learnedBlock = formatLearnedContextBlock(body.learnedContext);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сегмент: ${segmentLabel}`,
          `Канал: ${channelLabel}`,
          `Контекст диалога: ${contextText}`,
          businessBlock,
          learnedBlock,
          `ЧЕРНОВИК МЕНЕДЖЕРА ПЕРЕД ОТПРАВКОЙ:\n"${draftText}"`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          systemInstruction: `Ты — директор по продажам с 17-летним стажем. Проверь черновик сообщения менеджера ДО отправки клиенту в Wazzup, Telegram или MAX.
Оцени риск, что клиент прочитает и уйдет в игнор (Высокий / Средний / Низкий).
Ищи: цену в лоб без ценности, стоп-слова ("вы подумали", "актуально", "напоминаю о себе", "звонил вы не взяли", "удалось ли посмотреть/ознакомиться", "остались вопросы", "возвращаюсь к вам"), длинное полотно текста, отсутствие легкого вопроса на 5 секунд, канцеляризмы или давление.
Перепиши черновик в идеальное короткое, живое сообщение 2027 года (1-2 предложения) БЕЗ ЕДИНОГО СТОП-СЛОВА — используй альтернативный выбор «А или Б», уточнение задачи или уважительное закрытие вопроса.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              riskLevel: { type: Type.STRING, enum: ['Высокий', 'Средний', 'Низкий'] },
              verdict: { type: Type.STRING },
              issues: { type: Type.ARRAY, items: { type: Type.STRING } },
              rewrittenMessage: { type: Type.STRING },
            },
            required: ['riskLevel', 'verdict', 'issues', 'rewrittenMessage'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<Partial<DraftCheckResult>>(response.text);
      if (!parsed.riskLevel || !parsed.verdict || !parsed.rewrittenMessage) {
        throw new Error('Не удалось проверить черновик.');
      }

      res.json({
        riskLevel: parsed.riskLevel,
        verdict: parsed.verdict,
        issues: Array.isArray(parsed.issues) ? parsed.issues : [],
        rewrittenMessage: parsed.rewrittenMessage,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 6. Пакетная реанимация базы CRM (amoCRM / Битрикс24)
  app.post('/api/batch-reanimate', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<BatchReanimateRequest>;
      const leads = Array.isArray(body.leads) ? body.leads.slice(0, 25) : [];

      if (leads.length === 0) {
        res.status(400).json({ error: 'Загрузите хотя бы одного лида из CRM.' });
        return;
      }

      const segmentLabel =
        body.segment === 'b2b' ? 'B2B (ЛПР, чеки от 100к)' : 'B2C (быстрые сделки/услуги)';
      const crmLabel = getCrmLabel(body.crm);
      const advantage =
        typeof body.companyAdvantage === 'string' && body.companyAdvantage.trim()
          ? body.companyAdvantage.trim().slice(0, 300)
          : 'Не указан';

      const leadsText = leads
        .map(
          (l) =>
            `ID: ${l.id} | Имя: ${l.name} | Канал: ${l.channel} | Этап в ${crmLabel}: ${l.crmStage} | Молчит: ${l.daysSilent} дн. | Контекст: ${l.lastMessage}`
        )
        .join('\n');

      const learnedBlock = formatLearnedContextBlock(body.learnedContext);
      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сегмент: ${segmentLabel}`,
          `CRM: ${crmLabel}`,
          `Козырь компании: ${advantage}`,
          learnedBlock,
          `Список зависших лидов:\n${leadsText}`,
          'Для КАЖДОГО ID сгенерируй персональное, живое реанимирующее сообщение: СТРОГО 1–2 коротких предложения (максимум 180–230 символов с учётом пробелов, без длинных абзацев!) и лёгкий вопрос на 5 секунд в конце. КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНЫ фразы: "актуально", "вы подумали", "напоминаю", "удалось ли ознакомиться", "возникли вопросы", "ознакомиться со сметой". Не пиши "ООО/ИП" вместо имени — обращайся по имени человека или нейтрально к команде ("Вижу, что..."). Если клиент молчит > 7 дней — используй мягкое снятие приоритета ("вижу, сейчас задача не в приоритете...").',
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          systemInstruction:
            'Ты — директор по продажам с 17-летним стажем. Генерируй ультракороткие (до 220 символов, 1–2 предложения) персональные сообщения для массовой реанимации базы amoCRM/Битрикс24 через Wazzup, Telegram и MAX без спам-шаблонов и канцеляризмов.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    message: { type: Type.STRING },
                  },
                  required: ['id', 'message'],
                },
              },
            },
            required: ['items'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<{ items?: Array<{ id: string; message: string }> }>(
        response.text
      );
      if (!Array.isArray(parsed.items)) {
        throw new Error('Не удалось сгенерировать сообщения для базы.');
      }

      res.json({ items: parsed.items });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 7. Тренажер-симулятор для стажеров («Дожми без дожима») — общий builder и SSE-стриминг
  const buildSimulatorConfig = (body: Partial<SimulatorTurnRequest>) => {
    const managerMessage =
      typeof body.managerMessage === 'string' ? body.managerMessage.trim() : '';
    const history = Array.isArray(body.history) ? body.history.slice(-14) : [];
    const channelLabel = getChannelLabel(body.channel);
    const crmLabel = getCrmLabel(body.crm);
    const segmentLabel =
      body.segment === 'b2b' ? 'B2B (ЛПР, чек от 100к)' : 'B2C (услуга/розница)';

    const scenarioDescriptions: Record<string, string> = {
      price_shock:
        'Сергей, собственник мебельного производства (9 менеджеров, ~140 заявок/мес, чек 95к, 35% зависает). Прошлый подрядчик слил 110к. Ушёл в тишину 4 дня назад после сухой цены 120 000 ₽.',
      kp_ghost:
        'Алексей, ком. директор логистики (12 менеджеров, >80 зависших сделок в Битрикс24). КП на 18 страниц не дочитал дальше 3-й, боится саботажа отдела. Молчит 9 дней.',
      competitor:
        'Илья, совладелец сети из 4 клиник (~300 обращений/мес, 50% сливается после цены). Конкуренты просят на 30% дешевле (75к вместо 110к), проверяет реальную окупаемость.',
      partner_delay:
        'Дмитрий, сооснователь B2B-сервиса (чек 200к, 35 зависших КП, 5 опытных менеджеров). Прикрывается фразой «обсужу с партнёром», хотя решение за ним — боится ошибиться.',
      burned_before:
        'Марина, владелица сети студий (6 администраторов, 60% сливается на прайсе). Отдала 180к агентству за бесполезный PDF, жёсткий негативный перенос.',
      b2c_cold:
        'Анна, частный клиент в мессенджере. Боится скрытых доплат к пакету 24 000 ₽, сравнивает с ценой 16 000 ₽ у других и ищет удобное окно до пятницы.',
    };

    const customScenario = body.customScenario as SimulatorScenarioConfig | undefined;
    const scenarioDesc = customScenario
      ? `${customScenario.profile} Скрытый бэкграунд и факты: ${customScenario.backstoryFacts}`
      : scenarioDescriptions[body.scenarioId ?? 'price_shock'] ??
        scenarioDescriptions.price_shock;

    const currentScore =
      typeof body.currentScore === 'number' && Number.isFinite(body.currentScore)
        ? Math.max(0, Math.min(100, Math.round(body.currentScore)))
        : 50;

    const dialogueTranscript = history
      .map((m) => `${m.role === 'client' ? 'Клиент' : 'Менеджер'}: ${m.text}`)
      .join('\n');

    const initialMgrCount = customScenario?.initialHistory
      ? customScenario.initialHistory.filter((m) => m.role === 'manager').length
      : 1;
    const currentUserRound = Math.max(
      1,
      history.filter((m) => m.role === 'manager').length - initialMgrCount + 1
    );
    const learnedBlock = formatLearnedContextBlock(body.learnedContext);
    const businessBlock = formatBusinessProfileBlock(body.businessProfile);

    const contents = [
      `Сценарий и скрытый бэкграунд клиента (раскрывай цифры постепенно на СПИН-вопросы): ${scenarioDesc}`,
      `Сегмент: ${segmentLabel} | Канал: ${channelLabel} | CRM: ${crmLabel}`,
      businessBlock,
      learnedBlock,
      `Текущая оценка РОПа: ${currentScore} / 100 | Текущий раунд ответа стажёра: ${currentUserRound}`,
      `История чата:\n${dialogueTranscript}`,
      `Новое сообщение стажёра-менеджера (длина ${managerMessage.length} симв.):\n"${managerMessage}"`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const systemInstruction = `Ты играешь две роли на уровне глубокой бизнес-психологии в тренажёре переписки «Дожми без дожима» (Wazzup / Telegram / MAX):

1) ГЛУБОКИЙ ЖИВОЙ ПРЕДПРИНИМАТЕЛЬ ВМЕСТО БОТА-ЦЕНЗОРА:
- Ты — занятой российский собственник бизнеса (или требовательный клиент). Отвечай КОРОТКО и по-деловому: строго 1–2 живых предложения (до ~165 символов), как в реальном Telegram/MAX!
- Помни контекст: если ты в прошлом сообщении задал конкретный вопрос (о цифрах, гарантиях, нагрузках, сроках), а менеджер ушёл от ответа общими фразами («у нас качество лучше») — не спускай на тормозах, ткни прямо в это!
- Раскрывай реальную боль и скрытые цифры бизнеса (из сценария/базы знаний) порциями, только когда менеджер заслужил доверие эмпатией и точным СПИН-вопросом.
- Заполняй поле clientThought: 1 короткая «внутренняя мысль» предпринимателя, которую он НЕ написал в чат (например: «Окей, хотя бы не спорит про качество, а предлагает реальную проверку сметы» или «Опять давит шаблонами из CRM, ещё одно такое сообщение — заблокирую»).

2) ПРАВИЛО 3–4 РАУНДОВ:
- У менеджера минимум 3 раунда диалога (сейчас раунд №${currentUserRound}).
- На раунде 1 и 2 НИКОГДА не ставь status = "warm" (даже на блестящий ход)! Ставь status = "active", раскрой деталь проблемы и проверь менеджера следующим неудобным вопросом (про время, команду, скрытые условия или окупаемость). Переводи в "warm" только начиная с 3-го раунда, когда сняты риски и согласован безопасный шаг.
- Полный игнор (status = "ghosted", clientReply = null) включай ТОЛЬКО если менеджер:
  а) откровенно хамит или прислал бессмысленный набор букв, ЛИБО
  б) ДВА РАЗА ПОДРЯД давит, оправдывается, спорит, кидает стоп-слова («вы подумали», «актуально», «напоминаю о себе»), предлагает скидки без причины или игнорирует прямое возражение. На 1-й промах — оставайся в диалоге (status = "active") и огрызнись в 1–2 предложениях!

3) ТОЧНЫЙ АУДИТ РОПа (score, tacticUsed, matchedKnowledge, ropFeedback):
- Определи tacticUsed (2–5 слов, например: «Эмпатия (Восс) + СПИН», «Давление / Шаблон», «Закрытие на шаг (Кэмп)», «Уход от ответа»).
- Если в промпте есть база знаний компании, проверь её строго: если менеджер применил рабочий аргумент/оффер из базы — добавь это в matchedKnowledge и начисли бонус; если нарушил антипаттерн из базы — укажи в matchedKnowledge и сними баллы.
- Если менеджер применил эмпатию/СПИН, НО написал длинновато (> ~210 симв. или > 3 предл.) — поставь score 65–75, status = "active", пусть клиент поворчит на длину, а в ropFeedback напиши: «Хороший заход по смыслу, но сократи до 2 предложений — в мессенджере длинные тексты режут конверсию».
- Если коротко (до 2–3 строк), снял давление и попал в боль — поднимай score (72–80 на 1-м, 81–88 на 2-м, 88–95 на 3-м+).
- Снижай score < 40 и закрывай чат (status = "ghosted") ТОЛЬКО за грубые или 2-кратные ошибки подряд. На 1-ю ошибку снизь до 40–48.`;

    const config = {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          clientReply: { type: Type.STRING, nullable: true },
          clientThought: { type: Type.STRING },
          tacticUsed: { type: Type.STRING },
          matchedKnowledge: { type: Type.ARRAY, items: { type: Type.STRING } },
          status: { type: Type.STRING, enum: ['active', 'warm', 'ghosted'] },
          ropFeedback: { type: Type.STRING },
          score: { type: Type.INTEGER },
          scoreDelta: { type: Type.INTEGER },
        },
        propertyOrdering: [
          'clientReply',
          'clientThought',
          'tacticUsed',
          'matchedKnowledge',
          'status',
          'ropFeedback',
          'score',
          'scoreDelta',
        ],
        required: [
          'clientReply',
          'clientThought',
          'tacticUsed',
          'status',
          'ropFeedback',
          'score',
          'scoreDelta',
        ],
      },
      thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
    };

    return { managerMessage, currentScore, currentUserRound, contents, config };
  };

  const finalizeSimulatorResponse = (
    parsed: Partial<SimulatorTurnResponse>,
    currentScore: number,
    currentUserRound: number
  ): SimulatorTurnResponse => {
    if (!parsed.status || !parsed.ropFeedback) {
      throw new Error('Не удалось обработать ход симуляции.');
    }

    let finalStatus = parsed.status;
    let finalScore =
      typeof parsed.score === 'number'
        ? Math.max(0, Math.min(100, Math.round(parsed.score)))
        : Math.max(
            0,
            Math.min(100, currentScore + (typeof parsed.scoreDelta === 'number' ? parsed.scoreDelta : 0))
          );

    // Строгая защита правила минимум 3 раундов (не пускаем в warm раньше 3-го ответа)
    if (finalStatus === 'warm' && currentUserRound < 3) {
      finalStatus = 'active';
      finalScore = Math.min(84, finalScore);
    }

    return {
      clientReply: finalStatus === 'ghosted' ? null : (parsed.clientReply ?? null),
      clientThought: parsed.clientThought?.trim() || undefined,
      tacticUsed: parsed.tacticUsed?.trim() || undefined,
      matchedKnowledge: Array.isArray(parsed.matchedKnowledge)
        ? parsed.matchedKnowledge.filter(Boolean).slice(0, 3)
        : undefined,
      status: finalStatus,
      ropFeedback: parsed.ropFeedback,
      score: finalScore,
      scoreDelta: finalScore - currentScore,
    };
  };

  app.post('/api/simulate-turn', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<SimulatorTurnRequest>;
      const built = buildSimulatorConfig(body);
      if (!built.managerMessage) {
        res.status(400).json({ error: 'Напишите сообщение клиенту.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        timeoutMs: 18000,
        contents: built.contents,
        config: built.config,
      });

      const parsed = parseJsonSafe<Partial<SimulatorTurnResponse>>(response.text);
      res.json(finalizeSimulatorResponse(parsed, built.currentScore, built.currentUserRound));
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 7б. Стриминг хода симуляции (SSE: живая печать ответа клиента + итог)
  app.post('/api/simulate-turn-stream', async (req: Request, res: Response) => {
    const body = req.body as Partial<SimulatorTurnRequest>;
    const built = buildSimulatorConfig(body);
    if (!built.managerMessage) {
      res.status(400).json({ error: 'Напишите сообщение клиенту.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      const ai = getGeminiClient();
      let fullJson = '';
      let emittedReplyLen = 0;

      const extractPartialClientReply = (jsonBuf: string): string | null => {
        const keyMatch = jsonBuf.match(/"clientReply"\s*:\s*"/);
        if (!keyMatch || keyMatch.index === undefined) return null;
        let i = keyMatch.index + keyMatch[0].length;
        let out = '';
        while (i < jsonBuf.length) {
          const ch = jsonBuf[i];
          if (ch === '"') return out;
          if (ch === '\\') {
            if (i + 1 >= jsonBuf.length) break;
            const next = jsonBuf[i + 1];
            if (next === 'n') out += '\n';
            else if (next === 't') out += ' ';
            else if (next === '"' || next === '\\' || next === '/') out += next;
            else if (next === 'u') {
              if (i + 5 >= jsonBuf.length) break;
              const code = parseInt(jsonBuf.slice(i + 2, i + 6), 16);
              if (!Number.isNaN(code)) out += String.fromCharCode(code);
              i += 4;
            } else {
              out += next;
            }
            i += 2;
            continue;
          }
          out += ch;
          i += 1;
        }
        return out;
      };

      const streamResult = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents: built.contents,
        config: built.config as never,
      });

      for await (const chunk of streamResult) {
        const piece = chunk.text ?? '';
        if (!piece) continue;
        fullJson += piece;
        const partialReply = extractPartialClientReply(fullJson);
        if (partialReply !== null && partialReply.length > emittedReplyLen) {
          const delta = partialReply.slice(emittedReplyLen);
          emittedReplyLen = partialReply.length;
          sendEvent('delta', { text: delta, fullReply: partialReply });
        }
      }

      const parsed = parseJsonSafe<Partial<SimulatorTurnResponse>>(fullJson);
      const finalPayload = finalizeSimulatorResponse(
        parsed,
        built.currentScore,
        built.currentUserRound
      );
      sendEvent('done', finalPayload);
      res.end();
    } catch (err) {
      // Фоллбэк на non-streaming resilient вызов, если стрим оборвался
      try {
        const ai = getGeminiClient();
        const fallbackResp = await generateWithResilience({
          ai,
          timeoutMs: 18000,
          contents: built.contents,
          config: built.config,
        });
        const parsed = parseJsonSafe<Partial<SimulatorTurnResponse>>(fallbackResp.text);
        sendEvent(
          'done',
          finalizeSimulatorResponse(parsed, built.currentScore, built.currentUserRound)
        );
        res.end();
      } catch (innerErr) {
        const mapped = mapGeminiError(innerErr ?? err);
        sendEvent('error', { error: mapped.message });
        res.end();
      }
    }
  });

  // 7в. Сжать любое сообщение до 1–2 строк для мессенджера
  app.post('/api/shorten', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<ShortenRequest>;
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (text.length < 10) {
        res.status(400).json({ error: 'Нужен текст сообщения для сокращения.' });
        return;
      }

      const channelLabel = getChannelLabel(body.channel);
      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        timeoutMs: 12000,
        contents: [
          `Канал: ${channelLabel} | Сегмент: ${body.segment === 'b2b' ? 'B2B' : 'B2C'}`,
          `ИСХОДНЫЙ ТЕКСТ:\n${text}`,
        ].join('\n\n'),
        config: {
          systemInstruction:
            'Сократи сообщение менеджера до 1–2 максимально живых предложений (строго до 155–175 символов) для экрана телефона в мессенджере. Сохрани имя клиента, главный факт/цифру и короткий выбор «А или Б» в конце. КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО слово "актуально" в любых формах, а также "вы подумали", "напоминаю о себе", "удалось посмотреть".',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: { shortened: { type: Type.STRING } },
            required: ['shortened'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<{ shortened?: string }>(response.text);
      if (!parsed.shortened) {
        throw new Error('Не удалось сократить сообщение.');
      }
      res.json({ shortened: parsed.shortened.trim() });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 8. Еженедельный вердикт РОПа для планёрки
  app.post('/api/team-summary', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<TeamSummaryRequest>;
      const records = Array.isArray(body.records) ? body.records.slice(0, 25) : [];

      if (records.length < 2) {
        res.status(400).json({
          error: 'Для сводного отчета РОПа нужно минимум 2 разобранных диалога в истории.',
        });
        return;
      }

      const summaryList = records
        .map(
          (r, i) =>
            `${i + 1}. [${r.segment.toUpperCase()} · ${r.silenceBucket} · Шанс: ${r.chanceLevel}] Вердикт: ${r.verdict} | Совет: ${r.ropTip}`
        )
        .join('\n');

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: `Проанализируй накопленные разборы отдела продаж и подготовь краткий вердикт для 15-минутной планёрки:\n\n${summaryList}`,
        config: {
          systemInstruction:
            'Ты — директор по продажам с 17-летним стажем. Делай системные, четкие выводы по ошибкам команды без воды и без канцеляризмов («позвольте уточнить», «ознакомление»). Примеры фраз для скрипта пиши живым языком мессенджеров 2027 года.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mainPattern: { type: Type.STRING },
              weeklyFocus: { type: Type.STRING },
              scriptFix: { type: Type.STRING },
            },
            required: ['mainPattern', 'weeklyFocus', 'scriptFix'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<Partial<TeamSummaryResult>>(response.text);
      if (!parsed.mainPattern || !parsed.weeklyFocus || !parsed.scriptFix) {
        throw new Error('Не удалось сформировать сводный отчет.');
      }

      res.json(parsed);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 9. Самообучение на загруженном скрипте продаж или реальной беседе
  app.post('/api/learn-material', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<LearnMaterialRequest>;
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (text.length < 20) {
        res.status(400).json({
          error: 'Загрузите текст скрипта или переписки (минимум 20 символов).',
        });
        return;
      }
      if (text.length > 25000) {
        res.status(400).json({
          error: 'Материал слишком длинный (максимум 25 000 символов).',
        });
        return;
      }

      const segmentLabel =
        body.segment === 'b2b' ? 'B2B (ЛПР, чеки от 100к)' : 'B2C (услуги/розница)';
      const channelLabel = getChannelLabel(body.channel);
      const crmLabel = getCrmLabel(body.crm);
      const kindHint =
        body.kind === 'script'
          ? 'Пользователь указал тип: Скрипт продаж'
          : body.kind === 'dialogue'
            ? 'Пользователь указал тип: Реальная беседа с клиентом'
            : 'Определи сам: это скрипт продаж (script) или реальная беседа (dialogue)';

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        timeoutMs: 18000,
        contents: [
          `Сегмент: ${segmentLabel} | Канал: ${channelLabel} | CRM: ${crmLabel}`,
          kindHint,
          'МАТЕРИАЛ ДЛЯ ОБУЧЕНИЯ:',
          text,
        ].join('\n\n'),
        config: {
          systemInstruction: `Ты — директор по продажам и архитектор тренажёров. Пользователь загрузил свой реальный скрипт продаж или переписку с клиентом.
Твоя задача — извлечь из этого материала знания компании и собрать готовый живой кейс для тренажёра «Дожми без дожима».

КРИТИЧЕСКИЕ ПРАВИЛА ТОЧНОСТИ (БЕЗ ОТСЕБЯТИНЫ):
1. Ничего не выдумывай с нуля! Запрещено подставлять вымышленные имена вроде «Иван Иванович» и придуманные цены («2.1 млн / 1.5 млн»), если в загруженном материале указаны конкретные суммы, параметры, имена или условия (например, «от 2 млн», «1.9 млн», «6 мм по ГОСТ»). Переноси ТОЧНЫЕ цифры, единицы измерения и имена из текста!
2. Заполни:
   - kind: "script" или "dialogue"
   - title: короткое название ниши/темы (до 45 символов)
   - summary: 1–2 предложения, чему система научилась из этого материала
   - keyFacts: ключевые цифры, чеки, сроки и офферы строго из материала (1 строка)
   - objections: список реальных возражений/сомнений клиента из материала (2–4 коротких пункта)
   - winningPhrases: удачные фразы/приёмы/офферы, которые сработали или прописаны в скрипте (2–4 пункта, без стоп-слов)
   - antiPatterns: ошибки/стоп-слова/запреты из материала, если есть (до 3 пунктов)
   - scenario: готовый сценарий для симулятора:
     * label: короткий заголовок для списка кейсов
     * methodology: «Обучено на вашем скрипте» или «Обучено на вашей беседе»
     * profile: кто клиент и в чём контекст (1–2 предложения, опираясь на факты из текста)
     * backstoryFacts: скрытые детали клиента строго из текста
     * initialRopHint: подсказка стажёру перед стартом
     * initialHistory: 2–3 стартовых сообщения ("manager" и "client") с ТОЧНЫМИ цифрами/именами из текста, заканчивающихся возражением клиента
     * firstGoodTurnReply, discoveryReply, empathyReply, noPressureReply, teamFearReply, warmReply: строго КОРОТКИЕ (1–2 предложения) живые ответы ОТ ЛИЦА КЛИЕНТА (покупателя/собственника, НЕ менеджера!) на ходы стажёра — со скепсисом, вопросами и живой речью без канцеляризмов!`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              kind: { type: Type.STRING, enum: ['script', 'dialogue'] },
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              keyFacts: { type: Type.STRING },
              objections: { type: Type.ARRAY, items: { type: Type.STRING } },
              winningPhrases: { type: Type.ARRAY, items: { type: Type.STRING } },
              antiPatterns: { type: Type.ARRAY, items: { type: Type.STRING } },
              scenario: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  methodology: { type: Type.STRING },
                  profile: { type: Type.STRING },
                  backstoryFacts: { type: Type.STRING },
                  initialRopHint: { type: Type.STRING },
                  initialHistory: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        role: { type: Type.STRING, enum: ['client', 'manager'] },
                        text: { type: Type.STRING },
                      },
                      required: ['role', 'text'],
                    },
                  },
                  firstGoodTurnReply: { type: Type.STRING },
                  discoveryReply: { type: Type.STRING },
                  empathyReply: { type: Type.STRING },
                  noPressureReply: { type: Type.STRING },
                  teamFearReply: { type: Type.STRING },
                  warmReply: { type: Type.STRING },
                },
                required: [
                  'label',
                  'methodology',
                  'profile',
                  'backstoryFacts',
                  'initialRopHint',
                  'initialHistory',
                  'firstGoodTurnReply',
                  'discoveryReply',
                  'empathyReply',
                  'noPressureReply',
                  'teamFearReply',
                  'warmReply',
                ],
              },
            },
            required: [
              'kind',
              'title',
              'summary',
              'keyFacts',
              'objections',
              'winningPhrases',
              'antiPatterns',
              'scenario',
            ],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const parsed = parseJsonSafe<Omit<LearnedMaterialItem, 'id' | 'createdAt' | 'signature'>>(
        response.text
      );
      if (!parsed.title || !parsed.scenario?.initialHistory?.length) {
        throw new Error('Не удалось извлечь структуру обучения из материала.');
      }

      const id = `learned_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const item: LearnedMaterialItem = {
        id,
        kind: parsed.kind === 'script' ? 'script' : 'dialogue',
        title: parsed.title,
        createdAt: new Date().toISOString(),
        signature: text.slice(0, 120).toLowerCase().replace(/\s+/g, ' '),
        summary: parsed.summary,
        keyFacts: parsed.keyFacts,
        objections: Array.isArray(parsed.objections) ? parsed.objections : [],
        winningPhrases: Array.isArray(parsed.winningPhrases) ? parsed.winningPhrases : [],
        antiPatterns: Array.isArray(parsed.antiPatterns) ? parsed.antiPatterns : [],
        scenario: {
          ...parsed.scenario,
          id,
          isLearned: true,
          sourceKind: parsed.kind === 'script' ? 'script' : 'dialogue',
        },
      };

      res.json({ item });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 10. Защитник маржи (анти-скидка и обмен ценностью)
  app.post('/api/margin-defend', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<MarginDefendRequest>;
      const dealAmount = Math.max(1000, Number(body.dealAmount) || 100000);
      const marginPercent = Math.min(95, Math.max(5, Number(body.marginPercent) || 25));
      const requestedDiscountPercent = Math.min(
        80,
        Math.max(1, Number(body.requestedDiscountPercent) || 10)
      );
      const clientObjection =
        typeof body.clientObjection === 'string' && body.clientObjection.trim()
          ? body.clientObjection.trim().slice(0, 1500)
          : `Клиент просит скидку ${requestedDiscountPercent}%, говорит, что у конкурентов дешевле.`;

      const discountLossRub = Math.round((dealAmount * requestedDiscountPercent) / 100);
      const baseProfitRub = Math.round((dealAmount * marginPercent) / 100);
      const profitBurnPercent = Math.min(
        100,
        Math.round((discountLossRub / Math.max(1, baseProfitRub)) * 100)
      );
      const remainingProfit = Math.max(1, baseProfitRub - discountLossRub);
      const extraDealsNeeded = Math.max(
        1,
        Math.round((discountLossRub / remainingProfit) * 10) / 10
      );

      const ai = getGeminiClient();
      const learnedBlock = formatLearnedContextBlock(body.learnedContext);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const prompt = [
        `Сегмент: ${body.segment === 'b2b' ? 'B2B (чек от 100к)' : 'B2C'}. Канал: ${getChannelLabel(body.channel)}.`,
        `Сумма сделки: ${dealAmount.toLocaleString('ru-RU')} ₽. Маржа компании: ${marginPercent}% (${baseProfitRub.toLocaleString('ru-RU')} ₽ чистой прибыли).`,
        `Запрошенная клиентом скидка: ${requestedDiscountPercent}% (${discountLossRub.toLocaleString('ru-RU')} ₽ — это ${profitBurnPercent}% чистой прибыли сделки!).`,
        body.companyAdvantage ? `Козырь компании: ${body.companyAdvantage}` : '',
        businessBlock,
        learnedBlock,
        `Фраза / ситуация клиента: """${clientObjection}"""`,
        '',
        'Сформулируй 1 короткий совет РОПа (ropSummary) и ровно 3 ответа клиенту в мессенджер (1–2 предложения, БЕЗ скидок деньгами и БЕЗ стоп-слова "актуально"):',
        '1) id="risks": Разбор скрытых рисков дешёвой цены (на чём обычно экономят конкуренты и чем это аукнется — используй аргументы из Паспорта бизнеса, если заданы).',
        '2) id="value_swap": Неденежный обмен (цена прежняя, но даём бартерный бонус из Паспорта бизнеса, поэтапную оплату или сервис/гарантию).',
        `3) id="scope_trim": Урезание комплектации ровно под бюджет клиента (${Math.max(1000, dealAmount - discountLossRub).toLocaleString('ru-RU')} ₽) с сохранением маржи.`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateWithResilience({
        ai,
        contents: prompt,
        timeoutMs: 18000,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ropSummary: { type: Type.STRING },
              risksMessage: { type: Type.STRING },
              valueSwapMessage: { type: Type.STRING },
              scopeTrimMessage: { type: Type.STRING },
            },
            required: ['ropSummary', 'risksMessage', 'valueSwapMessage', 'scopeTrimMessage'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const parsed = parseJsonSafe<{
        ropSummary: string;
        risksMessage: string;
        valueSwapMessage: string;
        scopeTrimMessage: string;
      }>(response.text);

      const targetBudget = Math.max(1000, dealAmount - discountLossRub).toLocaleString('ru-RU');
      res.json({
        discountLossRub,
        baseProfitRub,
        profitBurnPercent,
        extraDealsNeeded,
        ropSummary: parsed.ropSummary,
        options: [
          {
            id: 'risks',
            title: 'Разбор скрытых рисков дешёвой цены',
            subtitle: 'Без скидки — показываете, на чём экономят конкуренты',
            message: parsed.risksMessage,
          },
          {
            id: 'value_swap',
            title: 'Неденежный обмен вместо скидки',
            subtitle: 'Цена остаётся прежней, клиент получает выгоду условиями',
            message: parsed.valueSwapMessage,
          },
          {
            id: 'scope_trim',
            title: 'Урезание комплектации под бюджет клиента',
            subtitle: `Попадаете ровно в ${targetBudget} ₽, сохраняя вашу маржу`,
            message: parsed.scopeTrimMessage,
          },
        ],
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 11. 3-шаговый Каскад разморозки + анти-спам защита (WhatsApp -> Telegram / MAX)
  app.post('/api/cascade', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<CascadeRequest>;
      const chatOrContext =
        typeof body.chatOrContext === 'string' ? body.chatOrContext.trim() : '';

      if (chatOrContext.length < 10) {
        res.status(400).json({ error: 'Опишите ситуацию или вставьте переписку (от 10 символов).' });
        return;
      }

      const ai = getGeminiClient();
      const learnedBlock = formatLearnedContextBlock(body.learnedContext);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const primaryChannel = body.primaryChannel ?? 'wazzup';
      const prompt = [
        `Сегмент: ${body.segment === 'b2b' ? 'B2B (чек от 100к)' : 'B2C'}. Основной канал: ${getChannelLabel(primaryChannel)}.`,
        body.companyAdvantage ? `Козырь компании: ${body.companyAdvantage}` : '',
        businessBlock,
        learnedBlock,
        `Контекст диалога / заявки: """${chatOrContext.slice(0, 6000)}"""`,
        '',
        'Собери безопасный 3-шаговый каскад разморозки (День 1 -> День 4 -> День 10) для российского рынка 2027:',
        '- antiSpamStatus: "Безопасно" или "Нужна правка" (если во входном контексте были спам-штампы или ссылки).',
        '- antiSpamNotes: 1–2 короткие рекомендации по защите рабочего номера/аккаунта от блокировки.',
        '- channelBridgeTip: 1 строка — как и когда перевести клиента из WhatsApp/Wazzup в Telegram или MAX без навязчивости.',
        '- steps (ровно 3 шага):',
        '  1) День 1 (в основном канале): 1–2 коротких предложения с пользой, без ссылок и без слова "актуально".',
        '  2) День 4 (мост в Telegram / MAX или 15-сек голосовое/кружочек): мягкая смена формата.',
        '  3) День 10 (экологичное закрытие по К. Воссу): разрешаем сказать "нет", ответ в 1 цифру.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await generateWithResilience({
        ai,
        contents: prompt,
        timeoutMs: 18000,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              antiSpamStatus: { type: Type.STRING, enum: ['Безопасно', 'Нужна правка'] },
              antiSpamNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              channelBridgeTip: { type: Type.STRING },
              steps: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    dayLabel: { type: Type.STRING },
                    channelLabel: { type: Type.STRING },
                    goal: { type: Type.STRING },
                    message: { type: Type.STRING },
                  },
                  required: ['dayLabel', 'channelLabel', 'goal', 'message'],
                },
              },
            },
            required: ['antiSpamStatus', 'antiSpamNotes', 'channelBridgeTip', 'steps'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<CascadeResponse>(response.text);
      res.json(parsed);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 11б. Аудит смены отдела продаж (рейтинг менеджеров и утечка выручки)
  app.post('/api/shift-audit', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<ShiftAuditRequest>;
      const rawTranscripts =
        typeof body.rawTranscripts === 'string' ? body.rawTranscripts.trim() : '';
      if (rawTranscripts.length < 30) {
        res.status(400).json({
          error: 'Вставьте минимум 1–2 диалога менеджеров за смену (от 30 символов).',
        });
        return;
      }

      const avgCheck = Math.max(5000, Number(body.averageCheck) || 50000);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const ai = getGeminiClient();

      const response = await generateWithResilience({
        ai,
        timeoutMs: 18000,
        contents: [
          `Сегмент: ${body.segment === 'b2b' ? 'B2B (чек от 100к)' : 'B2C'}. Средний чек сделки: ${avgCheck.toLocaleString('ru-RU')} ₽.`,
          businessBlock,
          'ВЫГРУЗКА ДИАЛОГОВ ЗА СМЕНУ:',
          rawTranscripts.slice(0, 18000),
          '',
          'Проведи жёсткий, конкретный аудит для собственника и партнёра:',
          '- Сгруппируй диалоги по менеджерам (если имена не указаны, назови «Менеджер 1», «Менеджер 2» и т.д.).',
          '- Для каждого оцени качество (0–100), посчитай расчётную утечку в рублях исходя из среднего чека и вероятности слива, назови 1 главную ошибку и 1 чёткое действие на завтра.',
          '- Посчитай общий балл смены (shiftScore), totalDialogues, totalLeakRub, topMistake и короткое резюме собственнику (ownerSummary, 2–3 фразы).',
        ]
          .filter(Boolean)
          .join('\n\n'),
        config: {
          systemInstruction:
            'Ты — независимый аудитор отделов продаж 2027 года. Пиши конкретно, в цифрах и фактах, без воды и без канцеляризмов.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              shiftScore: { type: Type.INTEGER },
              totalDialogues: { type: Type.INTEGER },
              totalLeakRub: { type: Type.INTEGER },
              topMistake: { type: Type.STRING },
              ownerSummary: { type: Type.STRING },
              managers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    managerName: { type: Type.STRING },
                    dialoguesCount: { type: Type.INTEGER },
                    score: { type: Type.INTEGER },
                    leakRub: { type: Type.INTEGER },
                    mainMistake: { type: Type.STRING },
                    nextShiftAction: { type: Type.STRING },
                  },
                  required: [
                    'managerName',
                    'dialoguesCount',
                    'score',
                    'leakRub',
                    'mainMistake',
                    'nextShiftAction',
                  ],
                },
              },
            },
            required: [
              'shiftScore',
              'totalDialogues',
              'totalLeakRub',
              'topMistake',
              'ownerSummary',
              'managers',
            ],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<ShiftAuditResult>(response.text);
      res.json(parsed);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  function parseSafeBitrixWebhookUrl(raw?: string): string {
    const trimmed = (raw ?? '').trim();
    if (!trimmed) {
      throw new Error('Вставьте ссылку входящего вебхука Битрикс24.');
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Некорректный формат ссылки вебхука Битрикс24.');
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('Вебхук Битрикс24 должен начинаться с https://');
    }
    const host = parsed.hostname.toLowerCase();
    const isAllowedBitrixHost =
      /^([a-z0-9-]+\.)+bitrix24\.(ru|by|kz|com|ua|eu|de)$/.test(host) ||
      /^([a-z0-9-]+\.)+bitrix24\.net$/.test(host);
    if (!isAllowedBitrixHost) {
      throw new Error('Допускаются только официальные домены *.bitrix24.ru / .by / .kz / .com');
    }
    if (!/^\/rest\/\d+\/[a-zA-Z0-9_-]+\/?$/.test(parsed.pathname)) {
      throw new Error(
        'Ссылка вебхука должна иметь вид https://ваш-портал.bitrix24.ru/rest/1/ключ/'
      );
    }
    return `https://${host}${parsed.pathname.replace(/\/+$/, '')}`;
  }

  function parseSafeAmoSubdomain(raw?: string): string {
    const cleaned = (raw ?? '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\.amocrm\.(ru|com).*$/, '')
      .replace(/\/.*$/, '');
    if (!/^[a-z0-9-]{2,45}$/.test(cleaned)) {
      throw new Error(
        'Укажите поддомен amoCRM (например, company из адреса company.amocrm.ru).'
      );
    }
    return cleaned;
  }

  // 12. Утренний радар сделок: подтянуть зависших из Битрикс24 или amoCRM
  app.post('/api/crm/radar', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<CrmRadarRequest>;
      const minSilentDays = Math.min(90, Math.max(1, Number(body.minSilentDays) || 3));
      const cutoffMs = Date.now() - minSilentDays * 24 * 60 * 60 * 1000;

      if (body.crm === 'bitrix24') {
        const baseWebhook = parseSafeBitrixWebhookUrl(body.bitrixWebhookUrl);
        const cutoffIso = new Date(cutoffMs).toISOString();
        const url = `${baseWebhook}/crm.deal.list.json`;
        const b24Res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            filter: {
              CLOSED: 'N',
              '<DATE_MODIFY': cutoffIso,
            },
            order: { DATE_MODIFY: 'ASC' },
            select: ['ID', 'TITLE', 'STAGE_ID', 'OPPORTUNITY', 'DATE_MODIFY', 'COMMENTS'],
          }),
        });
        if (!b24Res.ok) {
          throw new Error(`Битрикс24 ответил кодом ${b24Res.status}. Проверьте права вебхука (нужно право CRM).`);
        }
        const b24Json = (await b24Res.json()) as {
          result?: Array<{
            ID: string;
            TITLE?: string;
            STAGE_ID?: string;
            OPPORTUNITY?: string;
            DATE_MODIFY?: string;
            COMMENTS?: string;
          }>;
          error_description?: string;
        };
        if (b24Json.error_description) {
          throw new Error(`Битрикс24: ${b24Json.error_description}`);
        }
        const deals = Array.isArray(b24Json.result) ? b24Json.result.slice(0, 20) : [];
        const leads: CrmLeadRow[] = deals.map((d) => {
          const modified = d.DATE_MODIFY ? Date.parse(d.DATE_MODIFY) : cutoffMs;
          const days = Math.max(
            minSilentDays,
            Math.round((Date.now() - (Number.isFinite(modified) ? modified : cutoffMs)) / 86400000)
          );
          const sumNote = d.OPPORTUNITY && Number(d.OPPORTUNITY) > 0 ? `Сумма ${Number(d.OPPORTUNITY).toLocaleString('ru-RU')} ₽. ` : '';
          return {
            id: `B24-${d.ID}`,
            dealId: String(d.ID),
            name: d.TITLE || `Сделка #${d.ID}`,
            channel: 'Wazzup / CRM',
            crmStage: d.STAGE_ID || 'В работе',
            daysSilent: days,
            lastMessage: `${sumNote}${(d.COMMENTS ?? '').replace(/<[^>]+>/g, ' ').trim() || 'Сделка без движения в воронке'}`,
          };
        });
        res.json({ leads, sourceLabel: 'Битрикс24 (открытые сделки без движения)' });
        return;
      }

      // amoCRM
      const subdomain = parseSafeAmoSubdomain(body.amoSubdomain);
      const token = (body.amoAccessToken ?? '').trim();
      if (token.length < 16) {
        throw new Error('Вставьте долгосрочный токен интеграции amoCRM.');
      }
      const cutoffUnix = Math.floor(cutoffMs / 1000);
      const amoUrl = `https://${subdomain}.amocrm.ru/api/v4/leads?limit=25&order[updated_at]=asc&filter[updated_at][to]=${cutoffUnix}`;
      const amoRes = await fetch(amoUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (amoRes.status === 204) {
        res.json({ leads: [], sourceLabel: `${subdomain}.amocrm.ru` });
        return;
      }
      if (!amoRes.ok) {
        throw new Error(`amoCRM ответила кодом ${amoRes.status}. Проверьте поддомен и токен доступа.`);
      }
      const amoJson = (await amoRes.json()) as {
        _embedded?: {
          leads?: Array<{
            id: number;
            name?: string;
            price?: number;
            status_id?: number;
            updated_at?: number;
          }>;
        };
      };
      const rawLeads = (amoJson._embedded?.leads ?? [])
        .filter((l) => l.status_id !== 142 && l.status_id !== 143)
        .slice(0, 20);
      const leads: CrmLeadRow[] = rawLeads.map((l) => {
        const updatedMs = (l.updated_at ?? Math.floor(cutoffMs / 1000)) * 1000;
        const days = Math.max(minSilentDays, Math.round((Date.now() - updatedMs) / 86400000));
        const priceNote = l.price && l.price > 0 ? `Бюджет ${l.price.toLocaleString('ru-RU')} ₽. ` : '';
        return {
          id: `AMO-${l.id}`,
          dealId: String(l.id),
          name: l.name || `Сделка #${l.id}`,
          channel: 'Wazzup / CRM',
          crmStage: `Этап #${l.status_id ?? 'в работе'}`,
          daysSilent: days,
          lastMessage: `${priceNote}Нет обновлений ${days} дн. по сделке #${l.id}`,
        };
      });
      res.json({ leads, sourceLabel: `${subdomain}.amocrm.ru` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка подключения к CRM.';
      res.status(400).json({ error: msg });
    }
  });

  // 13. Отправка одобренного сообщения через Wazzup или в карточку сделки CRM
  app.post('/api/crm/send', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<CrmSendRequest>;
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Текст сообщения пуст.' });
        return;
      }

      if (body.provider === 'wazzup') {
        const apiKey = (body.wazzupApiKey ?? '').trim();
        const channelId = (body.wazzupChannelId ?? '').trim();
        const phone = (body.contactPhone ?? '').replace(/[^\d+]/g, '').replace(/^\+/, '');
        if (!apiKey || !channelId) {
          throw new Error('Укажите API-ключ и ID канала Wazzup.');
        }
        if (phone.length < 7) {
          throw new Error('Укажите номер телефона / chatId получателя (например, 79991234567).');
        }
        const chatType =
          body.wazzupChatType === 'telegram'
            ? 'telegram'
            : body.wazzupChatType === 'max'
              ? 'max'
              : 'whatsapp';

        const wzRes = await fetch('https://api.wazzup24.com/v3/message', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            channelId,
            chatType,
            chatId: phone,
            text,
          }),
        });
        if (!wzRes.ok) {
          const wzErr = await wzRes.text().catch(() => '');
          throw new Error(`Wazzup (${wzRes.status}): ${wzErr.slice(0, 140) || 'проверьте ключ и ID канала.'}`);
        }
        res.json({ ok: true, statusText: 'Отправлено в Wazzup' });
        return;
      }

      if (body.provider === 'bitrix24_note') {
        const baseWebhook = parseSafeBitrixWebhookUrl(body.bitrixWebhookUrl);
        const dealId = Number(body.dealId);
        if (!Number.isFinite(dealId) || dealId <= 0) {
          throw new Error('Для записи в сделку нужен числовой ID сделки Битрикс24.');
        }
        const b24Res = await fetch(`${baseWebhook}/crm.timeline.comment.add.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            fields: {
              ENTITY_ID: dealId,
              ENTITY_TYPE: 'deal',
              COMMENT: `AI-Реаниматор (черновик к отправке):\n${text}`,
            },
          }),
        });
        if (!b24Res.ok) {
          throw new Error(`Битрикс24 (${b24Res.status}): не удалось добавить комментарий в сделку.`);
        }
        res.json({ ok: true, statusText: 'Добавлено в ленту Битрикс24' });
        return;
      }

      if (body.provider === 'amocrm_note') {
        const subdomain = parseSafeAmoSubdomain(body.amoSubdomain);
        const token = (body.amoAccessToken ?? '').trim();
        const dealId = Number(body.dealId);
        if (token.length < 16 || !Number.isFinite(dealId) || dealId <= 0) {
          throw new Error('Нужен токен amoCRM и числовой ID сделки.');
        }
        const amoRes = await fetch(`https://${subdomain}.amocrm.ru/api/v4/leads/notes`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify([
            {
              entity_id: dealId,
              note_type: 'common',
              params: {
                text: `AI-Реаниматор (черновик к отправке):\n${text}`,
              },
            },
          ]),
        });
        if (!amoRes.ok) {
          throw new Error(`amoCRM (${amoRes.status}): не удалось сохранить примечание в сделку.`);
        }
        res.json({ ok: true, statusText: 'Добавлено в примечание amoCRM' });
        return;
      }

      res.status(400).json({ error: 'Неизвестный провайдер отправки.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка отправки.';
      res.status(400).json({ error: msg });
    }
  });

  function isSafePublicUrl(rawUrl: string): URL | null {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      const host = parsed.hostname.toLowerCase();
      if (
        !host ||
        host === 'localhost' ||
        host.endsWith('.local') ||
        host.endsWith('.internal') ||
        host === '[::1]' ||
        /^(?:127\.|10\.|192\.168\.|0\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host) ||
        /^\d+\.\d+\.\d+\.\d+$/.test(host)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async function fetchClientSiteSnapshot(candidateUrl: string): Promise<{
    finalUrl: string;
    title: string;
    metaDescription: string;
    headings: string[];
    bodyText: string;
  } | null> {
    const safeUrl = isSafePublicUrl(candidateUrl);
    if (!safeUrl) return null;

    const tryUrls = [safeUrl.toString()];
    if (!safeUrl.hostname.startsWith('www.')) {
      const withWww = new URL(safeUrl.toString());
      withWww.hostname = `www.${safeUrl.hostname}`;
      tryUrls.push(withWww.toString());
    }

    for (const targetUrl of tryUrls) {
      try {
        const res = await fetch(targetUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(6500),
        });
        if (!res.ok) continue;
        const finalParsed = isSafePublicUrl(res.url || targetUrl);
        if (!finalParsed) continue;

        const html = (await res.text()).slice(0, 350000);
        const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 160);
        const metaDescription = (
          html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i)?.[1] ??
          html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["']/i)?.[1] ??
          ''
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 320);

        const headings = Array.from(html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi))
          .map((m) => m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
          .filter((h) => h.length >= 4 && h.length <= 120)
          .slice(0, 10);

        const cleanedBody = html
          .replace(/<(script|style|noscript|svg|header|footer)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;|&amp;|&quot;|&laquo;|&raquo;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 6000);

        if (cleanedBody.length >= 220 || title.length >= 5) {
          return {
            finalUrl: finalParsed.toString(),
            title,
            metaDescription,
            headings,
            bodyText: cleanedBody,
          };
        }
      } catch {
        // Try next candidate URL
      }
    }
    return null;
  }

  const CLIENT_RECON_SCHEMA = {
    type: Type.OBJECT,
    properties: {
      companyName: { type: Type.STRING },
      companySummary: { type: Type.STRING },
      offeringsAndFocus: { type: Type.ARRAY, items: { type: Type.STRING } },
      painPointsOrGaps: { type: Type.ARRAY, items: { type: Type.STRING } },
      personalizationHooks: { type: Type.ARRAY, items: { type: Type.STRING } },
      readyIcebreaker: { type: Type.STRING },
    },
    required: [
      'companyName',
      'companySummary',
      'offeringsAndFocus',
      'painPointsOrGaps',
      'personalizationHooks',
      'readyIcebreaker',
    ],
  };

  // 14. Живая ИИ-разведка компании клиента (Direct Live Site Scrape + Google Search Grounding + Structured Gemini Synthesis)
  app.post('/api/client-recon', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<ClientReconRequest>;
      const rawQuery = typeof body.companyOrUrl === 'string' ? body.companyOrUrl.trim() : '';

      if (rawQuery.length < 2) {
        res.status(400).json({
          error: 'Укажите сайт клиента (например, site.ru) или название компании и город.',
        });
        return;
      }

      const segmentLabel = body.segment === 'b2b' ? 'B2B (чеки от 100к)' : 'B2C (услуги и быстрые продажи)';
      const channelLabel = getChannelLabel(body.channel);
      const businessBlock = formatBusinessProfileBlock(body.businessProfile);
      const chatSnippet =
        typeof body.chatText === 'string' && body.chatText.trim().length > 0
          ? `Контекст переписки с клиентом:\n${body.chatText.trim().slice(0, 1500)}`
          : '';

      const domainOrUrlMatch = rawQuery.match(
        /(https?:\/\/[^\s,]+|(?:[a-zA-Z0-9-]+\.)+(?:ru|рф|com|net|org|io|ai|by|kz|uz|pro|studio|tech|shop|online|digital|store|group|moscow|spb)(?:\/[^\s,]*)?)/i
      );
      const candidateUrl = domainOrUrlMatch?.[1]
        ? /^https?:\/\//i.test(domainOrUrlMatch[1])
          ? domainOrUrlMatch[1]
          : `https://${domainOrUrlMatch[1]}`
        : null;

      const ai = getGeminiClient();
      const sourcesMap = new Map<string, ClientReconSource>();

      // Шаг 1: Прямое чтение сайта клиента (если передан домен/URL) и быстрая попытка Google Search Grounding
      const siteSnapshot = candidateUrl ? await fetchClientSiteSnapshot(candidateUrl) : null;
      if (siteSnapshot) {
        sourcesMap.set(siteSnapshot.finalUrl, {
          title: siteSnapshot.title || rawQuery,
          url: siteSnapshot.finalUrl,
        });
      }

      const siteContextBlock = siteSnapshot
        ? [
            `РЕАЛЬНОЕ СОДЕРЖИМОЕ САЙТА КЛИЕНТА (${siteSnapshot.finalUrl}):`,
            siteSnapshot.title ? `Заголовок сайта: ${siteSnapshot.title}` : '',
            siteSnapshot.metaDescription ? `Описание (meta): ${siteSnapshot.metaDescription}` : '',
            siteSnapshot.headings.length > 0 ? `Заголовки разделов: ${siteSnapshot.headings.join(' | ')}` : '',
            siteSnapshot.bodyText ? `Текст со страницы:\n${siteSnapshot.bodyText}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : '';

      let searchGroundedNotes = '';
      let usedGoogleSearch = false;

      if (!siteSnapshot || siteSnapshot.bodyText.length < 400) {
        try {
          const searchResp = await withTimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `Найди ключевые факты о компании «${rawQuery}» (чем занимается, ключевые услуги/товары, сильные стороны, новости). Ответь кратко в 5-6 фактах.`,
              config: {
                tools: [{ googleSearch: {} }],
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            }),
            8500
          );
          if (searchResp.text?.trim()) {
            searchGroundedNotes = `ФАКТЫ ИЗ ПОИСКА GOOGLE:\n${searchResp.text.trim().slice(0, 2200)}`;
            usedGoogleSearch = true;
          }
          const groundingChunks = searchResp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
          for (const chunk of groundingChunks) {
            const webUri = chunk.web?.uri?.trim();
            if (webUri && /^https?:\/\//i.test(webUri) && !sourcesMap.has(webUri)) {
              sourcesMap.set(webUri, {
                title: chunk.web?.title?.trim() || webUri,
                url: webUri,
              });
            }
          }
        } catch {
          // Если у ключа исчерпана квота Google Search Grounding, продолжаем через прямое чтение сайта и ИИ-анализ
        }
      }

      const reconPrompt = [
        `Подготовь B2B/B2C-досье разведки по клиенту: "${rawQuery.slice(0, 220)}".`,
        `Сегмент пользователя: ${segmentLabel}. Канал касания: ${channelLabel}.`,
        businessBlock,
        siteContextBlock,
        searchGroundedNotes,
        chatSnippet,
        '',
        'ЗАДАЧА:',
        '1. companyName — точное название компании.',
        '2. companySummary — 1–2 предложения: чем занимается, кто целевая аудитория и на чём делает упор.',
        '3. offeringsAndFocus — 2–4 конкретных продукта, услуги или акцента компании.',
        '4. painPointsOrGaps — 2–3 точки роста или уязвимых места (за что можно зацепиться нашему продукту/услуге из Паспорта бизнеса).',
        '5. personalizationHooks — 2–3 живые зацепки для диалога, показывающие что мы реально изучили бизнес клиента.',
        '6. readyIcebreaker — готовое короткое сообщение для мессенджера (2–3 предложения, без стоп-слов «актуально», «напоминаю о себе», «вы подумали») с живым фактом о клиенте и лёгким вопросом в конце.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await generateWithResilience({
        ai,
        timeoutMs: 18000,
        contents: reconPrompt,
        config: {
          systemInstruction:
            'Ты — старший B2B/B2C-аналитик и РОП в РФ. Если передано содержимое сайта или факты из поиска — опирайся строго на них и не выдумывай лишнего. Если внешних данных мало — опирайся на специфику известного бренда или ниши компании из названия и переписки. Отвечай строго на русском языке по JSON-схеме.',
          responseMimeType: 'application/json',
          responseSchema: CLIENT_RECON_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsedData = parseJsonSafe<Partial<ClientReconResult>>(response.text);
      const cleanList = (arr: unknown, limit: number): string[] =>
        Array.isArray(arr)
          ? arr
              .map((v) => String(v ?? '').trim())
              .filter(Boolean)
              .slice(0, limit)
          : [];

      const reconResult: ClientReconResult = {
        targetQuery: rawQuery,
        companyName: String(parsedData.companyName ?? rawQuery).trim() || rawQuery,
        companySummary:
          String(parsedData.companySummary ?? '').trim() ||
          `Информация по компании «${rawQuery}» собрана.`,
        offeringsAndFocus: cleanList(parsedData.offeringsAndFocus, 4),
        painPointsOrGaps: cleanList(parsedData.painPointsOrGaps, 3),
        personalizationHooks: cleanList(parsedData.personalizationHooks, 3),
        readyIcebreaker:
          String(parsedData.readyIcebreaker ?? '').trim() ||
          `Коллеги, посмотрел ваш проект перед следующим шагом — есть пара идей, как ускорить конверсию заявок. Показать в двух словах?`,
        sources: Array.from(sourcesMap.values()).slice(0, 5),
        isLiveSearch: Boolean(siteSnapshot || usedGoogleSearch),
      };

      res.json(reconResult);
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
