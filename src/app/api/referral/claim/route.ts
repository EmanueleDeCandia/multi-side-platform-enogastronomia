import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { claimReferral } from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'accedi per collegare il tuo invito' }, 401);
  const limit = rateLimit(`claim:${user.id}:${clientIp(req)}`, 5, 60 * 60 * 1000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body?.code) return json({ ok: false, error: 'codice referral mancante' }, 400);
  const state = db();
  const result = claimReferral(state, user, String(body.code));
  if (!result.ok) return json(result, 409);
  return json(result, 201);
}
