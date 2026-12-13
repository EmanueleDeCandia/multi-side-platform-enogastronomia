import { z } from 'zod';
import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { createChallenge, listChallenges } from '@/lib/service';

export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  const venueId = url.searchParams.get('venue_id');
  const recipeId = url.searchParams.get('recipe_id');
  const status = url.searchParams.get('status');
  let rows = listChallenges(state);
  if (venueId) rows = rows.filter((c) => c.venue_id === venueId);
  if (recipeId) rows = rows.filter((c) => c.recipe_id === recipeId);
  if (status === 'open' || status === 'closed') rows = rows.filter((c) => c.status === status);
  return json({ ok: true, challenges: rows });
}

const CreateSchema = z.object({
  venue_id: z.string().min(1),
  recipe_id: z.string().min(1),
  title: z.string().min(5).max(120),
  brief: z.string().max(600).default(''),
  deadline: z.string().min(4),
});

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const parsed = CreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ ok: false, error: 'dati della sfida non validi' }, 400);
  const state = db();
  const result = createChallenge(state, {
    venueId: parsed.data.venue_id,
    recipeId: parsed.data.recipe_id,
    title: parsed.data.title,
    brief: parsed.data.brief,
    deadline: parsed.data.deadline,
    actorId: user.id,
  });
  if (!result.ok) return json(result, 403);
  return json({ ok: true, challenge: result.challenge }, 201);
}
