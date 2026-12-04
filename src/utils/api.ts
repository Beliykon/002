import {
  runLocalAnalyze,
  runLocalBatchReanimate,
  runLocalCascade,
  runLocalCheckDraft,
  runLocalClientRecon,
  runLocalLearnMaterial,
  runLocalMarginDefend,
  runLocalObjection,
  runLocalShiftAudit,
  runLocalShorten,
  runLocalSimulateTurn,
  runLocalTeamSummary,
} from './localReanimatorEngine';
import type {
  AnalyzeRequest,
  BatchReanimateRequest,
  CascadeRequest,
  ClientReconRequest,
  DraftCheckRequest,
  LearnMaterialRequest,
  MarginDefendRequest,
  ObjectionReplyRequest,
  ShiftAuditRequest,
  ShortenRequest,
  SimulatorTurnRequest,
  SimulatorTurnResponse,
  TeamSummaryRequest,
} from '../types/reanimator';

function normalizeApiBase(rawBase: string): string {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withProtocol.replace(/\/api$/i, '');
}

export function isStaticHostingWithoutBackend(): boolean {
  if (typeof window === 'undefined') return false;
  const base = normalizeApiBase(import.meta.env.VITE_API_BASE_URL ?? '');
  return window.location.hostname.endsWith('.github.io') && !base;
}

export function getApiUrl(path: string): string {
  const base = normalizeApiBase(import.meta.env.VITE_API_BASE_URL ?? '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

function handleStaticFallback<TRes>(path: string, payload: unknown): TRes | null {
  switch (path) {
    case '/api/analyze':
      return runLocalAnalyze(payload as AnalyzeRequest) as TRes;
    case '/api/client-recon':
      return runLocalClientRecon(payload as ClientReconRequest) as TRes;
    case '/api/objection':
      return runLocalObjection(payload as ObjectionReplyRequest) as TRes;
    case '/api/check-draft':
      return runLocalCheckDraft(payload as DraftCheckRequest) as TRes;
    case '/api/batch-reanimate':
      return runLocalBatchReanimate(payload as BatchReanimateRequest) as TRes;
    case '/api/simulate-turn':
      return runLocalSimulateTurn(payload as SimulatorTurnRequest) as TRes;
    case '/api/team-summary':
      return runLocalTeamSummary(payload as TeamSummaryRequest) as TRes;
    case '/api/learn-material':
      return runLocalLearnMaterial(payload as LearnMaterialRequest) as TRes;
    case '/api/shorten':
      return runLocalShorten(payload as ShortenRequest) as TRes;
    case '/api/margin-defend':
      return runLocalMarginDefend(payload as MarginDefendRequest) as TRes;
    case '/api/cascade':
      return runLocalCascade(payload as CascadeRequest) as TRes;
    case '/api/shift-audit':
      return runLocalShiftAudit(payload as ShiftAuditRequest) as TRes;
    case '/api/crm/radar':
    case '/api/crm/send':
      throw new Error(
        'Прямое подключение к amoCRM / Битрикс24 / Wazzup работает через серверную часть (см. раздел «Подключение и гид»). На статическом сайте используйте загрузку Excel или вставку таблицы.'
      );
    case '/api/extract-chat':
    case '/api/transcribe-audio':
      throw new Error(
        'Распознавание скриншотов и голосовых доступно при подключённом сервере. Вставьте текст переписки вручную — разбор сработает сразу.'
      );
    default:
      return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function postApi<TRes>(path: string, payload: unknown): Promise<TRes> {
  if (isStaticHostingWithoutBackend()) {
    const localResult = handleStaticFallback<TRes>(path, payload);
    if (localResult !== null) {
      await sleep(path === '/api/simulate-turn' ? 1600 : 1200);
      return localResult;
    }
  }

  let response: Response;
  try {
    response = await fetch(getApiUrl(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      'Не удалось подключиться к серверу API. Проверьте интернет-соединение и адрес сервера.'
    );
  }

  const rawText = await response.text();
  let parsed: (TRes & { error?: string }) | null = null;

  try {
    parsed = JSON.parse(rawText) as TRes & { error?: string };
  } catch {
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
      const localResult = handleStaticFallback<TRes>(path, payload);
      if (localResult !== null) {
        return localResult;
      }
    }
    throw new Error('Сервер вернул некорректный ответ. Попробуйте повторить запрос.');
  }

  if (!response.ok) {
    throw new Error(parsed?.error ?? `Ошибка сервера (${response.status}).`);
  }

  return parsed;
}

export async function streamSimulatorTurn(
  payload: SimulatorTurnRequest,
  onPartialReply: (partialReply: string) => void
): Promise<SimulatorTurnResponse> {
  if (isStaticHostingWithoutBackend()) {
    await sleep(650);
    const localResult = runLocalSimulateTurn(payload);
    if (localResult.clientReply) {
      const words = localResult.clientReply.split(' ');
      let built = '';
      for (let i = 0; i < words.length; i += 1) {
        built = i === 0 ? words[0] : `${built} ${words[i]}`;
        onPartialReply(built);
        await sleep(32);
      }
    }
    return localResult;
  }

  let response: Response;
  try {
    response = await fetch(getApiUrl('/api/simulate-turn-stream'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      'Не удалось подключиться к серверу API. Проверьте интернет-соединение и адрес сервера.'
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!response.ok && !contentType.includes('text/event-stream')) {
    const errText = await response.text();
    try {
      const errJson = JSON.parse(errText) as { error?: string };
      throw new Error(errJson.error ?? `Ошибка сервера (${response.status}).`);
    } catch {
      throw new Error(`Ошибка сервера (${response.status}).`);
    }
  }

  if (!contentType.includes('text/event-stream') || !response.body) {
    return postApi<SimulatorTurnResponse>('/api/simulate-turn', payload);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const streamState: {
    finalResult: SimulatorTurnResponse | null;
    streamError: string | null;
    receivedDelta: boolean;
  } = {
    finalResult: null,
    streamError: null,
    receivedDelta: false,
  };

  const processBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLine += line.slice(5).trim();
      }
    }
    if (!dataLine) return;
    try {
      const parsed = JSON.parse(dataLine) as {
        fullReply?: string;
        error?: string;
      } & Partial<SimulatorTurnResponse>;
      if (eventName === 'delta' && typeof parsed.fullReply === 'string') {
        streamState.receivedDelta = true;
        onPartialReply(parsed.fullReply);
      } else if (eventName === 'done' && parsed.status) {
        streamState.finalResult = parsed as SimulatorTurnResponse;
      } else if (eventName === 'error' && parsed.error) {
        streamState.streamError = parsed.error;
      }
    } catch {
      // Ignore malformed chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf('\n\n');
    while (idx !== -1) {
      const block = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (block) processBlock(block);
      idx = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim()) {
    processBlock(buffer.trim());
  }

  if (streamState.streamError) {
    throw new Error(streamState.streamError);
  }
  if (!streamState.finalResult) {
    return postApi<SimulatorTurnResponse>('/api/simulate-turn', payload);
  }
  if (!streamState.receivedDelta && streamState.finalResult.clientReply) {
    const words = streamState.finalResult.clientReply.split(' ');
    let built = '';
    for (let i = 0; i < words.length; i += 1) {
      built = i === 0 ? words[0] : `${built} ${words[i]}`;
      onPartialReply(built);
      await sleep(18);
    }
  }
  return streamState.finalResult;
}
