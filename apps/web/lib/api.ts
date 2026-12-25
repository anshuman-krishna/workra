import type { ApiErrorBody, AuthResponse } from '@workra/shared';
import { signedIn, signedOut, useAuth } from './auth';
import { API_ORIGIN } from './origin';

const BASE = `${API_ORIGIN}/api/v1`;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    // seconds, when the api asks to slow down.
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

export const messageOf = (err: unknown) =>
  err instanceof ApiError ? err.message : 'could not reach the server';

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

// how long to wait for an answer. a request sent from a tunnel would otherwise hang for minutes,
// and so would whoever pressed the button. a browser without a connection may still reach a
// server on the same machine, so it gets a moment too.
const WAIT = 20_000;
// for what takes its time on purpose, a model that writes or a month of files
export const LONG = 5 * 60_000;
const giveUp = (after: number) => AbortSignal.timeout(navigator.onLine ? after : 3000);

function send(method: Method, path: string, body?: unknown, wait = WAIT): Promise<Response> {
  const headers = new Headers();
  const { token } = useAuth.getState();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers.set('Content-Type', 'application/json');
  return fetch(BASE + path, {
    method,
    headers,
    credentials: 'include',
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    // an upload takes as long as it takes
    signal: form ? undefined : giveUp(wait),
  });
}

async function failure(res: Response): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
  return new ApiError(
    res.status,
    body?.error.code ?? 'unknown',
    body?.error.message ?? 'something went wrong',
    Number(res.headers.get('Retry-After')) || undefined,
  );
}

let refreshing: Promise<boolean> | null = null;

// one refresh at a time, however many requests found out that the token was stale. false
// means signed out. a network failure throws and leaves the session alone.
export function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const res = await send('POST', '/auth/refresh');
    if (res.ok) {
      const { user, accessToken } = (await res.json()) as AuthResponse;
      signedIn(user, accessToken);
      return true;
    }
    if (res.status === 401 || res.status === 403) {
      signedOut();
      return false;
    }
    throw await failure(res);
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request(method: Method, path: string, body?: unknown, wait?: number): Promise<Response> {
  let res = await send(method, path, body, wait);
  if (res.status === 401 && useAuth.getState().token && (await refresh())) {
    res = await send(method, path, body, wait);
  }
  if (!res.ok) throw await failure(res);
  return res;
}

export async function api<T = void>(method: Method, path: string, body?: unknown, wait?: number): Promise<T> {
  const res = await request(method, path, body, wait);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export function query(params: Record<string, string | number | undefined>): string {
  const set = Object.entries(params).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]]));
  return `?${new URLSearchParams(set)}`;
}

// for downloads that need the access token, which a plain link can't send.
export async function download(method: Method, path: string, body?: unknown): Promise<void> {
  const res = await request(method, path, body, LONG);
  const header = res.headers.get('Content-Disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(header)?.[1];
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = encoded ? decodeURIComponent(encoded) : 'download';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const absolute = (url: string) => new URL(url, API_ORIGIN || window.location.origin).href;
