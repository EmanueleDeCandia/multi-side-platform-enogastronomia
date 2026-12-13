import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { marketingMetrics } from '@/lib/service';

/** Aggregati di funnel senza dati personali (MF-10). */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  return json({ ok: true, metrics: marketingMetrics(state) });
}
