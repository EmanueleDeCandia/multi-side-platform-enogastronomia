import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { venueAnalytics } from '@/lib/service';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const state = db();
  const venue = state.venues.find((v) => v.id === id);
  if (!venue) return json({ ok: false, error: 'struttura non trovata' }, 404);
  return json({ ok: true, venue, analytics: venueAnalytics(state, id) });
}
