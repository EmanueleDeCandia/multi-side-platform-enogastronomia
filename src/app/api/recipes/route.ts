import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { leaderboard } from '@/lib/service';
import type { Province } from '@/lib/types';

export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  const province = url.searchParams.get('province') as Province | null;
  const mode = url.searchParams.get('mode');
  const q = (url.searchParams.get('q') ?? '').toLowerCase();

  let rows = leaderboard(state);
  if (province) rows = rows.filter((r) => r.recipe.province_origin === province);
  if (mode) rows = rows.filter((r) => r.recipe.mode === mode);
  if (q) rows = rows.filter((r) => r.recipe.title.toLowerCase().includes(q) || r.recipe.origin_town.toLowerCase().includes(q));

  return json({
    ok: true,
    recipes: rows.map((r) => ({
      ...r.recipe,
      venue: state.venues.find((v) => v.id === r.recipe.venue_id) ?? null,
      scores: r.scores,
    })),
  });
}

export async function POST(req: Request) {
  const state = db();
  const body = await req.json().catch(() => null);
  if (!body?.venue_id || !body?.title) return json({ ok: false, error: 'venue_id e title obbligatori' }, 400);
  const venue = state.venues.find((v) => v.id === body.venue_id);
  if (!venue) return json({ ok: false, error: 'struttura non trovata' }, 404);
  const recipe = {
    id: `r_${Date.now().toString(36)}`,
    venue_id: body.venue_id,
    title: body.title,
    province_origin: venue.province,
    origin_town: venue.town,
    mode: (body.mode === 'menu_lab' ? 'menu_lab' : 'contest') as 'contest' | 'menu_lab',
    story: body.story ?? '',
    ingredients: Array.isArray(body.ingredients) ? body.ingredients : [],
    techniques: Array.isArray(body.techniques) ? body.techniques : [],
    allergens: Array.isArray(body.allergens) ? body.allergens : [],
    fuori_menu: [] as string[],
  };
  state.recipes.push(recipe);
  const { persistSoon } = await import('@/lib/store');
  persistSoon(state);
  return json({ ok: true, recipe }, 201);
}
