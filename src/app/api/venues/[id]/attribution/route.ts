import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { staffAttribution } from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

/** MF-03: attribuzione in presenza assistita dallo staff, con PIN giornaliero. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const limit = rateLimit(`staff-attr:${user.id}:${clientIp(req)}`, 30, 60 * 60 * 1000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body?.referrer_code || !body?.customer || !body?.pin) {
    return json({ ok: false, error: 'codice invito, cliente e PIN obbligatori' }, 400);
  }
  const state = db();
  const result = staffAttribution(
    state,
    user.id,
    id,
    String(body.referrer_code),
    String(body.customer),
    String(body.pin),
  );
  if (!result.ok) return json(result, 403);
  return json(result, 201);
}
