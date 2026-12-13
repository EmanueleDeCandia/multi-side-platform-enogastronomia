import { db } from '@/lib/store';
import { authUser, deviceId, json } from '@/lib/api';
import { castVote } from '@/lib/service';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta per votare' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.recipe_id) return json({ ok: false, error: 'recipe_id obbligatorio' }, 400);
  const state = db();
  const result = castVote(state, user, body.recipe_id, deviceId(req));
  if (!result.ok) return json(result, 409);
  return json({ ...result, user });
}
