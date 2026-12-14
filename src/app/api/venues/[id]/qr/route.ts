import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { newId, signToken } from '@/lib/domain';
import { canOperateVenue } from '@/lib/authz';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  const state = db();
  const venue = state.venues.find((v) => v.id === id);
  if (!venue) return json({ ok: false, error: 'struttura non trovata' }, 404);
  if (!canOperateVenue(state, user, venue.id)) {
    return json({ ok: false, error: 'QR da tavolo riservati alla struttura' }, 403);
  }
  const qrId = newId('tqr');
  const qr = {
    id: qrId,
    venue_id: id,
    recipe_id: body?.recipe_id ?? null,
    label: body?.label ?? 'Tavolo 1',
    token: signToken({ kind: 'table_qr', qr_id: qrId, venue_id: id, recipe_id: body?.recipe_id ?? null }),
    created_at: new Date().toISOString(),
  };
  state.tableQrs.push(qr);
  persistSoon(state);
  return json({ ok: true, qr, url: `/vota/${qr.token}` }, 201);
}
