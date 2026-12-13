import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { venueDailyPin } from '@/lib/service';

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const { id } = await ctx.params;
  const state = db();
  const result = venueDailyPin(state, id, user.id);
  if (!result.ok) return json(result, 403);
  return json(result);
}
