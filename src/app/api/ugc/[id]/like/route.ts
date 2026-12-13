import { db, persistSoon } from '@/lib/store';
import { json } from '@/lib/api';

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const state = db();
  const v = state.ugcVariations.find((u) => u.id === id);
  if (!v) return json({ ok: false, error: 'variante non trovata' }, 404);
  v.likes += 1;
  persistSoon(state);
  return json({ ok: true, likes: v.likes });
}
