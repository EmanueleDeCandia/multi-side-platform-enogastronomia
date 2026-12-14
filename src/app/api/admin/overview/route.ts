import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { adminOverview } from '@/lib/service';
import { isAdmin } from '@/lib/authz';

/** Agenda dell'organizzazione: conteggi di piattaforma, nessun dato personale. */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  if (!isAdmin(user)) return json({ ok: false, error: 'panoramica riservata all’organizzazione' }, 403);
  return json({ ok: true, overview: adminOverview(db()) });
}
