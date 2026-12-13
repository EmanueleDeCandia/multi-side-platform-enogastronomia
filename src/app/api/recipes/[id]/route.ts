import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { recipeScores } from '@/lib/service';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const state = db();
  const recipe = state.recipes.find((r) => r.id === id);
  if (!recipe) return json({ ok: false, error: 'ricetta non trovata' }, 404);
  const venue = state.venues.find((v) => v.id === recipe.venue_id) ?? null;
  const ugc = state.ugcVariations.filter((u) => u.base_recipe_id === id);
  const evaluations = state.evaluations.filter((e) => e.recipe_id === id).map((e) => ({
    ...e,
    evaluator: state.users.find((u) => u.id === e.evaluator_id) ?? null,
  }));
  const experiences = state.experiences.filter((e) => e.linked_recipe_ids.includes(id));
  return json({
    ok: true,
    recipe: { ...recipe, venue, scores: recipeScores(state, id), ugc, evaluations, experiences },
  });
}
