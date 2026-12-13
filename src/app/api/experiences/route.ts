import { db } from '@/lib/store';
import { json } from '@/lib/api';

export async function GET() {
  const state = db();
  return json({
    ok: true,
    experiences: state.experiences.map((e) => ({
      ...e,
      venue: state.venues.find((v) => v.id === e.venue_id) ?? null,
      recipes: e.linked_recipe_ids.map((id) => state.recipes.find((r) => r.id === id)?.title ?? id),
    })),
  });
}
