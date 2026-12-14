import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { marketingMetrics } from '@/lib/service';
import { isAdmin } from '@/lib/authz';

/**
 * MF-10: aggregati di funnel per l'organizzazione. Non sono dati personali, ma
 * espongono fatturato, budget campagne e performance delle strutture: l'accesso
 * è riservato all'admin, come il resto dell'area marketing.
 */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  if (!isAdmin(user)) return json({ ok: false, error: 'dashboard marketing riservata all\u2019organizzazione' }, 403);
  const state = db();
  return json({ ok: true, metrics: marketingMetrics(state) });
}
