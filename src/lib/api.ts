import supabase from './supabase';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  auth?: boolean;
};

/**
 * Thin fetch wrapper that attaches the Supabase bearer token, serialises
 * query parameters and normalises errors into `ApiError`.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true } = options;

  let url = path.startsWith('/api') ? path : `/api${path}`;
  if (query) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
    });
    const qs = params.toString();
    if (qs) url += `${url.includes('?') ? '&' : '?'}${qs}`;
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (auth) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    throw new ApiError(
      err instanceof Error && err.name === 'AbortError'
        ? 'Request cancelled'
        : 'Network error — check your connection and try again.',
      0,
    );
  }

  const text = await res.text();
  let payload: { error?: string } | null = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { error: text.slice(0, 200) };
    }
  }

  if (!res.ok) {
    throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status);
  }
  return payload as unknown as T;
}

export const api = {
  get: <T,>(path: string, query?: RequestOptions['query']) => apiFetch<T>(path, { method: 'GET', query }),
  post: <T,>(path: string, body?: unknown, query?: RequestOptions['query']) => apiFetch<T>(path, { method: 'POST', body, query }),
  put: <T,>(path: string, body?: unknown, query?: RequestOptions['query']) => apiFetch<T>(path, { method: 'PUT', body, query }),
  patch: <T,>(path: string, body?: unknown, query?: RequestOptions['query']) => apiFetch<T>(path, { method: 'PATCH', body, query }),
  del: <T,>(path: string, query?: RequestOptions['query'], body?: unknown) => apiFetch<T>(path, { method: 'DELETE', query, body }),
};
