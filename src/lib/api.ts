import { NextResponse } from 'next/server';
import { db } from './store';
import { getUser } from './service';
import type { User } from './types';

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function err(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/** Utente corrente da header X-User-Id (auth demo harness). */
export function authUser(req: Request): User | null {
  const id = req.headers.get('x-user-id');
  return getUser(db(), id);
}

export { clientIp } from './ratelimit';

export function deviceId(req: Request): string {
  return req.headers.get('x-device-id') ?? 'dev_browser';
}
