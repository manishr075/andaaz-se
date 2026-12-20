import type { Ingredient, Status } from '../types';

const base = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const keyName = 'andaaz.access';
export const setKey = (key: string) => key ? sessionStorage.setItem(keyName, key) : sessionStorage.removeItem(keyName);

export class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export function describe(e: unknown) {
  return e instanceof Error ? e.message : 'Something went wrong. Please retry.';
}

export async function request(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const key = sessionStorage.getItem(keyName);
  if (key) headers.set('Authorization', 'Bearer ' + key);
  let res: Response;
  try {
    res = await fetch(base + path, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new RequestError('Cannot reach the recipe server. Check your connection and try again.', 0);
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => ({}))).detail;
    const message = typeof detail === 'string' ? detail : Array.isArray(detail)
      ? detail.map(d => d.loc.at(-1) + ' — ' + d.msg).join(' · ')
      : 'Request failed (' + res.status + '). Please retry.';
    throw new RequestError(message, res.status);
  }
  return res;
}

export async function api<T>(path: string, data?: unknown, revision?: number, method?: string): Promise<T> {
  const headers = new Headers();
  if (revision !== undefined) headers.set('If-Match', String(revision));
  if (data !== undefined) headers.set('Content-Type', 'application/json');
  const res = await request('/api/' + path, {
    method: method ?? (data === undefined ? 'GET' : 'POST'), headers, body: JSON.stringify(data),
  });
  return res.json();
}

export async function upload(file: File, status: Status): Promise<string> {
  if (status.s3Enabled) {
    const contentType = file.type || 'application/octet-stream';
    const result = await api<{ uploadUrl: string; s3Uri: string }>('sessions/upload-url', {
      filename: file.name, contentType, size: file.size,
    });
    if (!result.uploadUrl) throw new Error('Cloud storage unavailable.');
    const put = await fetch(result.uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file });
    if (!put.ok) throw new Error('Cloud upload failed. Please retry.');
    return result.s3Uri;
  }
  const form = new FormData();
  form.append('file', file);
  const res = await request('/api/sessions/upload-media', {method:'POST', body:form});
  return (await res.json()).url;
}

export async function mediaSource(url: string, signal: AbortSignal) {
  if (!url.startsWith('/api/media/')) return url;
  if (!sessionStorage.getItem(keyName)) return base + url;
  const blob = await (await request(url, { signal })).blob();
  return URL.createObjectURL(blob);
}

export const formatTime = (sec: number) => [Math.floor(sec/60), Math.floor(sec%60)]
  .map(n => String(n).padStart(2, '0')).join(':');

export function scale(item: Ingredient, ratio: number) {
  return item.baseGramsOrMl == null ? null : Number((item.baseGramsOrMl * ratio).toPrecision(6));
}

export const quantity = (item: Ingredient, ratio: number) => {
  const value = scale(item, ratio);
  return value == null ? 'To check' : [value, item.unit].join(' ').trim();
};

export function download(name: string, contents: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contents], { type }));
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
