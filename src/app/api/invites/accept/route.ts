import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { acceptVipInvite } from '@/lib/service';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.token) return json({ ok: false, error: 'token obbligatorio' }, 400);
  const result = acceptVipInvite(db(), body.token, user.id);
  if (!result.ok) return json(result, 409);
  return json({ ok: true, invite: result.invite, user: result.user });
}
