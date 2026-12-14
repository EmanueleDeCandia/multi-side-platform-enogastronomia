import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { redeemVoucher } from '@/lib/domain';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';
import { logEvent, queueNotification } from '@/lib/service';
import { canOperateVenue, isAdmin } from '@/lib/authz';

export async function POST(req: Request) {
  // MF-05: il riscatto è un'operazione della struttura, non del possessore del QR.
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'accesso struttura richiesto per riscattare' }, 401);
  const limit = rateLimit(`redeem:${user.id}:${clientIp(req)}`, 30, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body?.qr_token) return json({ ok: false, error: 'qr_token obbligatorio' }, 400);
  const state = db();

  // La struttura può essere indicata esplicitamente o dedotta dall'operatore.
  const owned = state.venues.filter((v) => canOperateVenue(state, user, v.id));
  const venue = body.venue_id
    ? state.venues.find((v) => v.id === body.venue_id)
    : owned.length === 1
      ? owned[0]
      : null;
  if (!venue) return json({ ok: false, error: 'struttura non indicata o non trovata' }, 400);
  if (!canOperateVenue(state, user, venue.id) && !isAdmin(user)) {
    return json({ ok: false, error: 'riscatto riservato alla struttura aderente' }, 403);
  }

  const result = redeemVoucher(state.vouchers, body.qr_token, venue.id);
  if (!result.ok) return json(result, 409);
  logEvent(state, 'voucher_redeemed', {
    userId: result.voucher!.user_id,
    meta: { voucher_id: result.voucher!.id, venue_id: venue.id, by: user.id, channel: 'venue' },
  });
  // MF-09: il titolare del premio sa che è stato consumato in struttura.
  queueNotification(state, {
    userId: result.voucher!.user_id,
    kind: 'voucher_used',
    dedupeKey: `voucher_used:${result.voucher!.id}`,
    meta: {
      voucher_id: result.voucher!.id,
      reward: result.voucher!.reward_type === 'welcome_10_percent' ? 'premio di benvenuto -10%' : result.voucher!.reward_type === 'discount_20_percent' ? 'sconto 20%' : 'pernottamento gratuito',
      experience: venue.name,
    },
  });
  persistSoon(state);
  return json({ ok: true, voucher: result.voucher });
}
