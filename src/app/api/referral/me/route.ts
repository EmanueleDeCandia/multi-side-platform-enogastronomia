import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { referralGraph, resolveReferralCode } from '@/lib/service';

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
    // Stato di attribuzione dell'utente: se assente, può ancora fare claim (MF-02)
    incomingReferral: graph.upline
      ? { referrer: graph.upline.referrer?.name ?? null, status: graph.upline.edge.status, since: graph.upline.edge.created_at }
      : null,
    myCode: resolveReferralCode(state, user.referral_code),
    direct: graph.edges.filter((e) => e.referrer_id === user.id && e.depth_level === 1),
    depth2: graph.edges.filter((e) => e.depth_level === 2 && graph.tree.some((n) => n.user_id === e.referrer_id)),
  });
}
