import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { newId } from '@/lib/domain';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'accreditamento stampa/pro richiesto' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.venue_id || !body?.date) return json({ ok: false, error: 'venue_id e date obbligatori' }, 400);
  const state = db();
  const booking = {
    id: newId('pb'),
    user_id: user.id,
    venue_id: body.venue_id,
    date: body.date,
    status: 'requested' as const,
    created_at: new Date().toISOString(),
  };
  state.pressBookings.push(booking);
  persistSoon(state);
  return json({ ok: true, booking }, 201);
}
