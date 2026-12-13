import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { referralGraph } from '@/lib/service';

export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  const graph = referralGraph(state, user.id);
  if (!graph) return json({ ok: false, error: 'utente non trovato' }, 404);
  // Chiavi storiche mantenute per i componenti esistenti (tracker, profilo)
  return json({
    ok: true,
    ...graph,
    direct: graph.edges.filter((e) => e.referrer_id === user.id && e.depth_level === 1),
    depth2: graph.edges.filter((e) => e.depth_level === 2 && graph.tree.some((n) => n.user_id === e.referrer_id)),
  });
}
