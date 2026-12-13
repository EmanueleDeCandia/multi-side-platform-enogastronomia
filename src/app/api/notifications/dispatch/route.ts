import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { dispatchNotifications } from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

/**
 * MF-09: worker di invio in demo. Le email sono già nell'outbox: qui si marca
 * la consegna. In produzione è un job schedulato con provider reale.
 * Un utente può svuotare solo la propria coda; l'admin tutta.
 */
export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const limit = rateLimit(`notify-dispatch:${user.id}:${clientIp(req)}`, 20, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const state = db();
  const result = dispatchNotifications(state, {
    userId: user.role === 'admin' ? null : user.id,
    limit: 100,
  });
  persistSoon(state);
  return json({ ok: true, ...result });
}
