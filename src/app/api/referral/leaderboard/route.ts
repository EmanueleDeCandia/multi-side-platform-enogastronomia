import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { referralLeaderboard } from '@/lib/service';

export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get('limit') ?? 10);
  return json({
    ok: true,
    // Hall of Fame: ordinata per impatto della rete (diretti, 2° livello, VIP)
    leaderboard: referralLeaderboard(state, Number.isFinite(limit) ? limit : 10),
  });
}
