import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { claimOnsiteFromTable } from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

/** MF-03: attribuzione dal QR del tavolo, con l'invitato già registrato. */
export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'accedi per collegare chi ti ha invitato' }, 401);
  const limit = rateLimit(`onsite:${user.id}:${clientIp(req)}`, 5, 60 * 60 * 1000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body?.code) return json({ ok: false, error: 'codice invito mancante' }, 400);
  const state = db();
  const result = claimOnsiteFromTable(
    state,
    user,
    String(body.code),
    typeof body.table_token === 'string' ? body.table_token : null,
  );
  if (!result.ok) return json(result, 409);
  return json(result, 201);
}
