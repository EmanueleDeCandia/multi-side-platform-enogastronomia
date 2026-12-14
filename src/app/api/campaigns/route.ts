import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { createCampaign, listCampaigns } from '@/lib/service';
import { canManageVenue, isAdmin, managedVenues } from '@/lib/authz';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';
import type { CampaignKind } from '@/lib/types';

/** MF-07: campagne con codice dedicato, budget sconti e cap premi. */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const url = new URL(req.url);
  const venueId = url.searchParams.get('venue_id');
  const state = db();
  const admin = isAdmin(user);
  if (venueId && !admin && !canManageVenue(state, user, venueId)) {
    return json({ ok: false, error: 'campagne riservate alla struttura' }, 403);
  }
  const visibleVenues = new Set(managedVenues(state, user).map((v) => v.id));
  const rows = listCampaigns(state, venueId ? { venueId } : undefined).filter(
    (c) => admin || (c.venue_id !== null && visibleVenues.has(c.venue_id)) || c.referrer?.id === user.id,
  );
  return json({ ok: true, campaigns: rows });
}

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const limit = rateLimit(`campaign-create:${user.id}:${clientIp(req)}`, 10, 60 * 60 * 1000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body?.name || !body?.kind) {
    return json({ ok: false, error: 'nome e tipologia della campagna sono obbligatori' }, 400);
  }
  const state = db();
  const res = createCampaign(state, user, {
    name: String(body.name),
    kind: String(body.kind) as CampaignKind,
    code: body.code ? String(body.code) : undefined,
    venueId: body.venue_id ? String(body.venue_id) : null,
    referrerUserId: body.referrer_user_id ? String(body.referrer_user_id) : null,
    startsAt: body.starts_at ? String(body.starts_at) : undefined,
    endsAt: body.ends_at ? String(body.ends_at) : undefined,
    budgetEur: Number(body.budget_eur),
    rewardCap: Number(body.reward_cap),
  });
  if (!res.ok) return json(res, 400);
  persistSoon(state);
  return json(res, 201);
}
