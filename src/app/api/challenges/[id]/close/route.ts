import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { closeChallenge } from '@/lib/service';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const { id } = await ctx.params;
  const body = await req.json().catch(() => ({}));
  const state = db();
  const challenge = state.variationChallenges.find((c) => c.id === id);
  if (!challenge) return json({ ok: false, error: 'sfida non trovata' }, 404);
  const venue = state.venues.find((v) => v.id === challenge.venue_id);
  if (venue && venue.owner_user_id !== user.id && user.role !== 'admin') {
    return json({ ok: false, error: 'solo la struttura proprietaria può chiudere la sfida' }, 403);
  }
  const result = closeChallenge(state, id, body?.winner_ugc_id);
  if (!result.ok) return json(result, 400);
  return json({
    ok: true,
    challenge: result.challenge,
    winner: result.winner,
    author: result.author ? { id: result.author.id, name: result.author.name } : null,
    badge: result.badge,
  });
}
