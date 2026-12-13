import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { adoptUgc } from '@/lib/service';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  if (!body?.venue_id) return json({ ok: false, error: 'venue_id obbligatorio' }, 400);
  const result = adoptUgc(db(), id, body.venue_id);
  if (!result.ok) return json(result, 409);
  return json({ ok: true, variation: result.variation, recipe: result.recipe });
}
