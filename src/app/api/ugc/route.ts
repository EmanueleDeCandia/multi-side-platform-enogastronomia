import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { createUgc } from '@/lib/service';
import { publicUser } from '@/lib/authz';

export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  const recipeId = url.searchParams.get('recipe_id');
  let rows = state.ugcVariations;
  if (recipeId) rows = rows.filter((u) => u.base_recipe_id === recipeId);
  return json({
    ok: true,
    variations: rows.map((u) => ({
      ...u,
      author: publicUser(state.users.find((x) => x.id === u.author_user_id)),
      base: state.recipes.find((r) => r.id === u.base_recipe_id) ?? null,
    })),
  });
}

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta per pubblicare una variante' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.base_recipe_id || !body?.title) return json({ ok: false, error: 'base_recipe_id e title obbligatori' }, 400);
  const state = db();
  const result = createUgc(state, {
    baseRecipeId: body.base_recipe_id,
    authorId: user.id,
    title: body.title,
    modifiedIngredients: Array.isArray(body.modified_ingredients) ? body.modified_ingredients : [],
    modifiedTechniques: Array.isArray(body.modified_techniques) ? body.modified_techniques : [],
    tastingNotes: body.tasting_notes ?? '',
    mediaUrls: Array.isArray(body.media_urls) ? body.media_urls : [],
    challengeId: typeof body.challenge_id === 'string' ? body.challenge_id : null,
  });
  if (!result.ok) return json(result, 400);
  return json({ ok: true, variation: result.variation, newBadge: result.newBadge, user }, 201);
}
