import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { addEvaluation } from '@/lib/service';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'accreditamento stampa/pro richiesto' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.recipe_id || !body?.criteria) return json({ ok: false, error: 'recipe_id e criteria obbligatori' }, 400);
  const result = addEvaluation(db(), {
    recipeId: body.recipe_id,
    evaluatorId: user.id,
    criteria: body.criteria,
    note: body.note ?? '',
  });
  if (!result.ok) return json(result, 403);
  return json({ ok: true, evaluation: result.evaluation }, 201);
}
