import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { venueAnalytics } from '@/lib/service';
import { canManageVenue } from '@/lib/authz';

/**
 * Analitiche della struttura: sono dati commerciali (voti, UGC, survey, badge
 * competitivi) e restano visibili solo a chi gestisce la struttura o all'admin.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  const venue = state.venues.find((v) => v.id === id);
  if (!venue) return json({ ok: false, error: 'struttura non trovata' }, 404);
  if (!canManageVenue(state, user, venue.id)) {
    return json({ ok: false, error: 'analitiche riservate alla struttura' }, 403);
  }
  return json({ ok: true, venue, analytics: venueAnalytics(state, id) });
}
