'use client';

const USER_KEY = 'marche_user_id';
const DEVICE_KEY = 'marche_device_id';

// La preview gira in un iframe: localStorage può essere negato (storage
// partizionato). Ogni accesso passa da qui con fallback in memoria + cookie,
// così l'identità demo non si perde mai e le chiamate API non falliscono.
const memory: Record<string, string> = {};

function readCookie(name: string): string | null {
  try {
    const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

function writeCookie(name: string, value: string) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    /* cookie bloccati: resta il fallback in memoria */
  }
}

function read(key: string): string | null {
  if (memory[key]) return memory[key];
  try {
    const v = window.localStorage.getItem(key);
    if (v) {
      memory[key] = v;
      return v;
    }
  } catch {
    /* localStorage non accessibile */
  }
  const c = readCookie(key);
  if (c) memory[key] = c;
  return c;
}

function write(key: string, value: string) {
  memory[key] = value;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* ignora */
  }
  writeCookie(key, value);
}

export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_browser';
  let d = read(DEVICE_KEY);
  if (!d) {
    d = `dev_${Math.random().toString(16).slice(2, 10)}`;
    write(DEVICE_KEY, d);
  }
  return d;
}

export function getCurrentUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return read(USER_KEY);
}

export function setCurrentUserId(id: string) {
  write(USER_KEY, id);
}

async function fetchUsers(): Promise<Array<{ id: string; role: string }>> {
  try {
    const res = await fetch('/api/auth/demo-users', { headers: { 'X-Device-Id': getDeviceId() } });
    if (!res.ok) return [];
    const data = (await res.json()) as { users?: Array<{ id: string; role: string }> };
    return data.users ?? [];
  } catch {
    return [];
  }
}

/** Recupera l'identità demo, rigenerandola se non c'è o se il server non la conosce più. */
export async function ensureIdentity(): Promise<string | null> {
  const users = await fetchUsers();
  if (!users.length) return getCurrentUserId();
  const current = getCurrentUserId();
  if (current && users.some((u) => u.id === current)) return current;
  const fallback = users.find((u) => u.id === 'u_votante') ?? users[0];
  setCurrentUserId(fallback.id);
  return fallback.id;
}

interface ApiOptions extends RequestInit {
  /** Numero di tentativi di ri-autenticazione su 401 (default 1). */
  retryAuth?: number;
}

export async function api<T = unknown>(path: string, init: ApiOptions = {}): Promise<T> {
  const { retryAuth = 1, ...rest } = init;

  const run = async (): Promise<{ status: number; body: unknown }> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(rest.headers as Record<string, string> | undefined),
    };
    const uid = getCurrentUserId();
    if (uid) headers['X-User-Id'] = uid;
    try {
      headers['X-Device-Id'] = getDeviceId();
    } catch {
      headers['X-Device-Id'] = 'dev_browser';
    }

    const res = await fetch(path, { ...rest, headers });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  };

  let { status, body } = await run();

  if (status === 401 && retryAuth > 0) {
    const id = await ensureIdentity();
    if (id) {
      ({ status, body } = await run());
    }
  }

  if (status < 200 || status >= 300) {
    const message =
      (body as { error?: string; reason?: string }).error ??
      (body as { reason?: string }).reason ??
      (status === 401
        ? 'Sessione demo non valida: seleziona un utente dal menu in alto e riprova.'
        : `Errore ${status}`);
    throw new Error(message);
  }

  return body as T;
}
