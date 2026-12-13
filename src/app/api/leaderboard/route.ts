import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { leaderboard } from '@/lib/service';

export async function GET() {
  const state = db();
  return json({
    ok: true,
    leaderboard: leaderboard(state).map((r, i) => ({
      rank: i + 1,
      recipe: r.recipe,
      venue: state.venues.find((v) => v.id === r.recipe.venue_id) ?? null,
      scores: r.scores,
    })),
  });
}
