import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { confirmAccreditation } from '@/lib/service';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'accedi per confermare la presenza' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.token) return json({ ok: false, error: 'token QR mancante' }, 400);
  const state = db();
  const result = confirmAccreditation(state, body.token, user.id);
  if (!result.ok) return json(result, 409);
  return json(result);
}
