import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { accessibleVenues } from '@/lib/authz';

/**
 * Elenco pubblico delle strutture. Con `?mine=1` restituisce solo le strutture
 * dell'account (staff incluso) o tutte quelle della piattaforma per l'admin.
 */
export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  if (url.searchParams.get('mine') !== '1') {
    return json({ ok: true, venues: state.venues });
  }
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  return json({ ok: true, venues: accessibleVenues(state, user) });
}
