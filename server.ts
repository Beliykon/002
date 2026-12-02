import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GenerateContentResponse, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AnalysisResult,
  AnalyzeRequest,
  BatchReanimateRequest,
  DraftCheckRequest,
  DraftCheckResult,
  ExtractChatRequest,
  ObjectionReplyRequest,
  ObjectionType,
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
  const perAttemptMs = params.timeoutMs ?? 7000;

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
      },
      required: ['verdict', 'chanceLevel', 'chanceNote'],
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
  required: ['diagnosis', 'scenario1', 'scenario2', 'scenario3', 'followUpMessage', 'ropTip'],
};

interface RawGeminiResponse {
  diagnosis: {
    verdict: string;
    chanceLevel: 'Высокий' | 'Средний' | 'Низкий';
    chanceNote: string;
  };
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

      const userPrompt = [
        `Сегмент: ${segmentLabel}`,
        `Мессенджер: ${channelLabel}`,
        `CRM-система: ${crmLabel}`,
        `Сколько дней молчит клиент: ${silenceBucket}`,
        `Главный козырь / оффер компании: ${companyAdvantage}`,
        '',
        'ПЕРЕПИСКА:',
        '---',
        chatText,
        '---',
      ].join('\n');

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: userPrompt,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const parsed = parseJsonSafe<RawGeminiResponse>(response.text);

      const result: AnalysisResult = {
        diagnosis: parsed.diagnosis,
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
              text: 'Расшифруй переписку с этого скриншота мессенджера (Wazzup в amoCRM/Битрикс24, Telegram или MAX). Определи по положению пузырей (справа — Менеджер, слева — Клиент) кто пишет, и верни чистый текст в формате:\nКлиент: ...\nМенеджер: ...\nБез лишних комментариев, дат интерфейса или системных иконок. Если видны имена — укажи в скобках.',
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: { chatText: { type: Type.STRING } },
            required: ['chatText'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = parseJsonSafe<{ chatText?: string }>(response.text);
      if (!parsed.chatText || parsed.chatText.trim().length < 5) {
        throw new Error('Не удалось распознать текст переписки на изображении.');
      }

      res.json({ chatText: parsed.chatText.trim() });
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

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сегмент: ${segmentLabel}`,
          `Мессенджер: ${channelLabel}`,
          `Козырь компании: ${advantage}`,
          `Ситуация: ${objectionLabels[objection] ?? objectionLabels.expensive}`,
          `Контекст исходной переписки:\n${chatText.slice(0, 3500)}`,
          'Напиши 1 короткий (2 предложения максимум), спокойный, достойный ответ в духе продаж 2027 года: без споров, без оправданий, без дожима и без стоп-слов. С микро-шагом или уважительным сохранением контакта.',
        ].join('\n\n'),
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

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сегмент: ${segmentLabel}`,
          `Канал: ${channelLabel}`,
          `Контекст диалога: ${contextText}`,
          `ЧЕРНОВИК МЕНЕДЖЕРА ПЕРЕД ОТПРАВКОЙ:\n"${draftText}"`,
        ].join('\n\n'),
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

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сегмент: ${segmentLabel}`,
          `CRM: ${crmLabel}`,
          `Козырь компании: ${advantage}`,
          `Список зависших лидов:\n${leadsText}`,
          'Для КАЖДОГО ID сгенерируй персональное, живое реанимирующее сообщение (1-2 предложения, с легким вопросом на 5 секунд). КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНЫ фразы: "актуально", "вы подумали", "напоминаю", "удалось ли ознакомиться", "возникли вопросы", "ознакомиться со сметой". Если клиент молчит > 7 дней — используй мягкое снятие приоритета ("вижу, сейчас задача не в приоритете...").',
        ].join('\n\n'),
        config: {
          systemInstruction:
            'Ты — директор по продажам с 17-летним стажем. Генерируй персональные живые сообщения для массовой реанимации базы amoCRM/Битрикс24 через Wazzup, Telegram и MAX без единого спам-шаблона и канцеляризма.',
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

  // 7. Тренажер-симулятор для стажеров («Дожми без дожима»)
  app.post('/api/simulate-turn', async (req: Request, res: Response) => {
    try {
      const body = req.body as Partial<SimulatorTurnRequest>;
      const managerMessage =
        typeof body.managerMessage === 'string' ? body.managerMessage.trim() : '';
      const history = Array.isArray(body.history) ? body.history.slice(-12) : [];

      if (!managerMessage) {
        res.status(400).json({ error: 'Напишите сообщение клиенту.' });
        return;
      }

      const channelLabel = getChannelLabel(body.channel);
      const crmLabel = getCrmLabel(body.crm);
      const segmentLabel =
        body.segment === 'b2b' ? 'B2B (ЛПР, чек от 100к)' : 'B2C (услуга/розница)';

      const scenarioDescriptions: Record<string, string> = {
        price_shock:
          'Клиент спросил цену в лоб, менеджер ранее сухо скинул прайс, клиент пропал на 4 дня.',
        kp_ghost:
          'В CRM (amoCRM/Битрикс24) висит отправленное КП уже 9 дней, ЛПР не отвечает.',
        competitor:
          'Клиент сказал, что уже смотрит альтернативу дешевле или работает с другим подрядчиком.',
      };

      const scenarioDesc =
        scenarioDescriptions[body.scenarioId ?? 'price_shock'] ??
        scenarioDescriptions.price_shock;

      const dialogueTranscript = history
        .map((m) => `${m.role === 'client' ? 'Клиент' : 'Менеджер'}: ${m.text}`)
        .join('\n');

      const ai = getGeminiClient();
      const response = await generateWithResilience({
        ai,
        contents: [
          `Сценарий: ${scenarioDesc}`,
          `Сегмент: ${segmentLabel} | Канал: ${channelLabel} | CRM: ${crmLabel}`,
          `История чата:\n${dialogueTranscript}`,
          `Новое сообщение стажера-менеджера:\n"${managerMessage}"`,
        ].join('\n\n'),
        config: {
          systemInstruction: `Ты одновременно играешь две роли:
1) Реальный российский предприниматель / коммерческий директор 2027 года в мессенджере (Wazzup / Telegram / MAX).
   Твоя психология:
   - Ты перегружен операционкой, считаешь маржу и уже обжигался на подрядчиках, которые «красиво продавали, а лидов больше не стало».
   - Ты боишься трёх вещей: слить бюджет впустую, потерять своё личное время на бесконечные созвоны/внедрение и получить саботаж от своих менеджеров.
   - Ты резко чувствуешь манипуляции, дожим, шаблонные вопросы («что вас тормозит?», «что смущает?», «ну что, вы подумали?», «актуально?»), пустые скидки и преждевременные призывы «давайте созвонимся на 30 минут».
   - Ты НЕ повторяешь свои прошлые фразы и ВСЕГДА цепляешься за конкретные слова менеджера (например, если менеджер пишет «аналитика бизнеса» — иронизируй про отчёты на 40 слайдов; если обещает «общий рост прибыли» — спрашивай, за какую конкретную метрику он отвечает; если отвечает одним словом «есть» — раздражённо проси сразу написать суть).
   - Пиши максимально живо, как занятой владелец бизнеса в Telegram/Wazzup («Слушайте», «Честно», «Ок, но...», короткие разговорные фразы без канцеляризмов).
   - Ты НЕ сдаёшься за 1 сообщение! Даже на хороший заход сначала проверяешь логику и задаёшь острый практический вопрос про деньги, нагрузку на команду или гарантии, и только за 2–4 осмысленных хода начинаешь теплеть.
2) Строгий опытный РОП, который разбирает психологический эффект хода стажера.

ПРАВИЛА СИМУЛЯЦИИ (Учитывай количество ходов менеджера в истории!):
- Если менеджер прислал бессмысленный обрывок (< 10 символов не в ответ на прямой вопрос «да/нет»), стоп-слова («вы подумали», «актуально», «напоминаю о себе», «не дозвонился») или откровенный спам/полотно > 300 символов:
  установи status = "ghosted", clientReply = null (прочитал и молча закрыл чат), scoreDelta = -20, а в ropFeedback жёстко разбери, почему предприниматель закрыл диалог.
- Если менеджер давит в лоб («что вас тормозит», «что-то смущает», «почему не отвечаете»), предлагает пустую скидку без смысла, пишет абстракции («общий рост прибыли», «аналитика бизнеса» без цифр) дважды подряд или тащит на созвон с первого сообщения:
  установи status = "active" (или "ghosted" на 3-й пустой ход), ответь живо и по-предпринимательски с привязкой к его словам, scoreDelta = -10 (или -5), и в ropFeedback объясни психологическую реакцию клиента.
- Если менеджер пишет нейтрально, но слишком общо/сухо без снятия рисков:
  установи status = "active", ответь как занятой скептик с встречным вопросом про цифры/смысл, scoreDelta = 5, и подскажи, чего не хватило.
- Если менеджер попал в психологию предпринимателя (снял давление, зашёл через окупаемость/риск команды/короткий пилот, предложил лёгкий выбор без обязательств):
  * Если это только 1-й ход менеджера в диалоге — НЕ ставь сразу "warm"! Поставь status = "active", scoreDelta = 15, и пусть клиент примет аргумент, но задаст следующий острый деловой вопрос (про саботаж отдела, время собственника или критерий результата пилота).
  * Если это уже 2-й+ ход менеджера и он последовательно снял страхи клиента — установи status = "warm", ответь конкретной готовностью посмотреть расчёт или назначить короткий шаг, scoreDelta = 25, и отметь сильный психологический приём в ropFeedback.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clientReply: { type: Type.STRING, nullable: true },
              status: { type: Type.STRING, enum: ['active', 'warm', 'ghosted'] },
              ropFeedback: { type: Type.STRING },
              scoreDelta: { type: Type.INTEGER },
            },
            required: ['status', 'ropFeedback', 'scoreDelta'],
          },
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      });

      const parsed = parseJsonSafe<Partial<SimulatorTurnResponse>>(response.text);
      if (!parsed.status || !parsed.ropFeedback) {
        throw new Error('Не удалось обработать ход симуляции.');
      }

      res.json({
        clientReply: parsed.status === 'ghosted' ? null : (parsed.clientReply ?? null),
        status: parsed.status,
        ropFeedback: parsed.ropFeedback,
        scoreDelta: typeof parsed.scoreDelta === 'number' ? parsed.scoreDelta : 0,
      });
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
