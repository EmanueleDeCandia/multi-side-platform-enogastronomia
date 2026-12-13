import { z } from 'zod';
import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { createVenueRecipe, leaderboard } from '@/lib/service';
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

const IngredientSchema = z.object({
  name: z.string().min(2).max(80),
  producer: z.string().min(2).max(80),
  certification: z.enum(['DOP', 'IGP', 'DOCG', 'DOC', 'Slow Food', 'Locale']).nullable().default(null),
  province: z.enum(['PU', 'AN', 'MC', 'FM', 'AP']),
  quantity: z.string().max(40).optional(),
});

const RecipeSchema = z.object({
  venue_id: z.string().min(1),
  title: z.string().min(5).max(120),
  story: z.string().max(1500).default(''),
  mode: z.enum(['contest', 'menu_lab']).default('menu_lab'),
  origin_town: z.string().max(60).optional(),
  ingredients: z.array(IngredientSchema).min(1, 'serve almeno un ingrediente'),
  techniques: z.array(z.string().max(60)).default([]),
  allergens: z.array(z.string().max(40)).default([]),
});

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta per pubblicare una ricetta' }, 401);
  const parsed = RecipeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json({ ok: false, error: `dati non validi: ${issue?.path.join('.') ?? 'payload'} — ${issue?.message ?? ''}` }, 400);
  }
  const state = db();
  const result = createVenueRecipe(state, {
    venueId: parsed.data.venue_id,
    actorId: user.id,
    title: parsed.data.title,
    story: parsed.data.story,
    mode: parsed.data.mode,
    originTown: parsed.data.origin_town,
    ingredients: parsed.data.ingredients,
    techniques: parsed.data.techniques,
    allergens: parsed.data.allergens,
  });
  if (!result.ok) return json(result, 403);
  return json({ ok: true, recipe: result.recipe }, 201);
}
