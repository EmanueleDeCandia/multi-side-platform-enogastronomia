import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { recipeScores } from '@/lib/service';

export async function GET(_req: Request, ctx: { params: Promise<{ recipeId: string }> }) {
  const { recipeId } = await ctx.params;
  const state = db();
  const recipe = state.recipes.find((r) => r.id === recipeId);
  if (!recipe) return json({ ok: false, error: 'ricetta non trovata' }, 404);
  const venue = state.venues.find((v) => v.id === recipe.venue_id) ?? null;
  const scores = recipeScores(state, recipeId);
  const kit = {
    press_kit: {
      title: recipe.title,
      origin: `${recipe.origin_town} (${recipe.province_origin})`,
      story: recipe.story,
      venue: venue ? { name: venue.name, town: venue.town, type: venue.type } : null,
      ingredient_traceability: recipe.ingredients.map((i) => ({
        ingredient: i.name,
        producer: i.producer,
        certification: i.certification,
        province: i.province,
      })),
      engagement: scores,
      generated_at: new Date().toISOString(),
    },
  };
  return json({ ok: true, ...kit });
}
