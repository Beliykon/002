import {
  runLocalAnalyze,
  runLocalBatchReanimate,
  runLocalCheckDraft,
  runLocalObjection,
  runLocalSimulateTurn,
  runLocalTeamSummary,
} from './localReanimatorEngine';
import type {
  AnalyzeRequest,
  BatchReanimateRequest,
  DraftCheckRequest,
  ObjectionReplyRequest,
  SimulatorTurnRequest,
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
