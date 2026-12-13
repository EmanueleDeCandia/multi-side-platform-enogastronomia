import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { listClaims } from '@/lib/service';

export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  return json({ ok: true, claims: listClaims(state, user.id) });
}
