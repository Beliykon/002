export function getApiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export async function postApi<TRes>(path: string, payload: unknown): Promise<TRes> {
  const response = await fetch(getApiUrl(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const rawText = await response.text();
  let parsed: (TRes & { error?: string }) | null = null;

  try {
    parsed = JSON.parse(rawText) as TRes & { error?: string };
  } catch {
    throw new Error(
      'Сервер API не ответил корректным JSON. Если сайт открыт на GitHub Pages, подключите работающий backend через переменную VITE_API_BASE_URL.'
    );
  }

  if (!response.ok) {
    throw new Error(parsed?.error ?? `Ошибка сервера (${response.status}).`);
  }

  return parsed;
}
