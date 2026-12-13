// Regressione: nella preview l'app gira in un iframe con storage bloccato.
// Se localStorage nega l'accesso, il composer UGC non deve fallire prima
// della chiamata di rete e l'identità demo deve essere rigenerata su 401.

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { api, ensureIdentity, getCurrentUserId, setCurrentUserId } from '../src/lib/client';

const cookieJar: Record<string, string> = {};
const blocked = () => {
  throw new Error('Access is denied for this document');
};

// @ts-expect-error mock minimale di window in ambiente Node
globalThis.window = { localStorage: { getItem: blocked, setItem: blocked } };
// @ts-expect-error mock minimale di document
globalThis.document = {
  get cookie() {
    return Object.entries(cookieJar)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join('; ');
  },
  set cookie(raw: string) {
    const [pair] = raw.split(';');
    const [k, v] = pair.split('=');
    cookieJar[k] = decodeURIComponent(v);
  },
};

interface Call {
  url: string;
  headers: Record<string, string>;
}

const calls: Call[] = [];
let userStatusQueue: number[] = [];
let ugcStatusQueue: number[] = [];

const USERS = [
  { id: 'u_admin', role: 'admin' },
  { id: 'u_votante', role: 'user' },
];

// @ts-expect-error stub di fetch
globalThis.fetch = async (url: string, init?: { headers?: Record<string, string> }) => {
  calls.push({ url, headers: init?.headers ?? {} });
  if (url === '/api/auth/demo-users' || url === '/api/auth/users') {
    const status = userStatusQueue.shift() ?? 200;
    return { ok: status === 200, status, json: async () => ({ users: USERS }) };
  }
  const status = ugcStatusQueue.shift() ?? 201;
  return {
    ok: status < 400,
    status,
    json: async () => (status < 400 ? { ok: true, variation: { id: 'ugc_x', title: 'Variante' } } : { ok: false, error: 'registrazione richiesta' }),
  };
};

beforeEach(() => {
  calls.length = 0;
  userStatusQueue = [];
  ugcStatusQueue = [];
});

describe('Identità demo con storage bloccato (iframe preview)', () => {
  it('ensureIdentity non lancia e sceglie u_votante', async () => {
    const id = await ensureIdentity();
    assert.equal(id, 'u_votante');
    assert.equal(getCurrentUserId(), 'u_votante');
  });

  it('api() non lancia eccezioni di storage e invia X-Device-Id', async () => {
    const res = await api<{ ok: boolean }>('/api/ugc', { method: 'POST', body: '{}' });
    assert.equal(res.ok, true);
    assert.ok(calls[0].headers['X-Device-Id'].startsWith('dev_'));
  });

  it('id demo non più presente nel seed → 401 → identità rigenerata e retry riuscito', async () => {
    setCurrentUserId('utente_fantasma');
    ugcStatusQueue = [401, 201];
    const res = await api<{ variation: { id: string } }>('/api/ugc', { method: 'POST', body: '{}' });
    assert.equal(res.variation.id, 'ugc_x');
    const ugcCalls = calls.filter((c) => c.url === '/api/ugc');
    assert.equal(ugcCalls.length, 2);
    assert.equal(ugcCalls[0].headers['X-User-Id'], 'utente_fantasma');
    assert.equal(ugcCalls[1].headers['X-User-Id'], 'u_votante');
  });

  it('errore server propagato con il suo messaggio', async () => {
    setCurrentUserId('u_admin');
    ugcStatusQueue = [400];
    await assert.rejects(
      () => api('/api/ugc', { method: 'POST', body: '{}' }),
      /registrazione richiesta/,
    );
  });
});
