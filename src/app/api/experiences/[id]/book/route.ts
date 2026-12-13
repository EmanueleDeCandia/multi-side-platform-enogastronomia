import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { xpForAction } from '@/lib/domain';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta per prenotare' }, 401);
  const state = db();
  const exp = state.experiences.find((e) => e.id === id);
  if (!exp) return json({ ok: false, error: 'esperienza non trovata' }, 404);
  if (exp.booked >= exp.capacity) return json({ ok: false, error: 'posti esauriti' }, 409);
  exp.booked += 1;
  user.xp_points += xpForAction('booking');
  persistSoon(state);
  return json({ ok: true, experience: exp, user });
}
