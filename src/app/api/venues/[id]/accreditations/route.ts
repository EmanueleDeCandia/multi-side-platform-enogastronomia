import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { eventRoster } from '@/lib/service';
import { canOperateVenue } from '@/lib/authz';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const state = db();
  const venue = state.venues.find((v) => v.id === id);
  if (!venue) return json({ ok: false, error: 'struttura non trovata' }, 404);
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  if (!canOperateVenue(state, user, venue.id)) {
    return json({ ok: false, error: 'roster riservato alla struttura organizzatrice' }, 403);
  }
  // Tutti gli eventi e le esperienze prenotabili: ogni prenotazione ha un QR
  const events = state.experiences.filter((e) => e.venue_id === id);
  return json({
    ok: true,
    events: events.map((e) => ({
      id: e.id,
      title: e.title,
      booked: e.booked,
      capacity: e.capacity,
      roster: eventRoster(state, e.id),
    })),
  });
}
