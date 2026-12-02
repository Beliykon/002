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

export async function postApi<TRes>(path: string, payload: unknown): Promise<TRes> {
  if (isStaticHostingWithoutBackend()) {
    throw new Error(
      'На GitHub Pages размещён только статический интерфейс без серверной части. Чтобы работали AI-разбор и тренажёр, разверните сервер (server.ts) и укажите его URL в переменной репозитория VITE_API_BASE_URL.'
    );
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
      'Не удалось подключиться к серверу API. Проверьте интернет-соединение и адрес сервера (VITE_API_BASE_URL).'
    );
  }

  const rawText = await response.text();
  let parsed: (TRes & { error?: string }) | null = null;

  try {
    parsed = JSON.parse(rawText) as TRes & { error?: string };
  } catch {
    throw new Error(
      'Сервер API вернул некорректный ответ вместо данных. Проверьте, что backend запущен и переменная VITE_API_BASE_URL указывает на него.'
    );
  }

  if (!response.ok) {
    throw new Error(parsed?.error ?? `Ошибка сервера (${response.status}).`);
  }

  return parsed;
}
