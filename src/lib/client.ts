'use client';

const USER_KEY = 'marche_user_id';
const DEVICE_KEY = 'marche_device_id';

export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_browser';
  let d = localStorage.getItem(DEVICE_KEY);
  if (!d) {
    d = `dev_${Math.random().toString(16).slice(2, 10)}`;
    localStorage.setItem(DEVICE_KEY, d);
  }
  return d;
}

export function getCurrentUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(USER_KEY);
}

export function setCurrentUserId(id: string) {
  localStorage.setItem(USER_KEY, id);
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) };
  const uid = getCurrentUserId();
  if (uid) headers['X-User-Id'] = uid;
  headers['X-Device-Id'] = getDeviceId();
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Errore ${res.status}`);
  return data as T;
}
