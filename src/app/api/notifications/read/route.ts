import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { markNotificationsRead } from '@/lib/service';

/** MF-09: segna come lette le comunicazioni del profilo. */
export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? body.ids.map(String) : undefined;
  const state = db();
  const marked = markNotificationsRead(state, user.id, ids);
  persistNow();
  return json({ ok: true, marked });

  function persistNow() {
    persistSoon(state);
  }
}
