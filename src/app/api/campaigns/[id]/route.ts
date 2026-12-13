import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { updateCampaign } from '@/lib/service';

/** MF-07: pausa/ripresa e ritocco di budget o cap di una campagna. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body) return json({ ok: false, error: 'corpo della richiesta mancante' }, 400);
  const state = db();
  const res = updateCampaign(state, user, id, {
    status: body.status === 'active' || body.status === 'paused' ? body.status : undefined,
    budgetEur: body.budget_eur !== undefined ? Number(body.budget_eur) : undefined,
    rewardCap: body.reward_cap !== undefined ? Number(body.reward_cap) : undefined,
    endsAt: body.ends_at ? String(body.ends_at) : undefined,
  });
  if (!res.ok) return json(res, 403);
  persistSoon(state);
  return json(res);
}
