import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';

// P0-2 della revisione: l'elenco utenti (con email) non è più pubblico.
export async function GET(req: Request) {
  const actor = authUser(req);
  if (!actor || actor.role !== 'admin') {
    return json({ ok: false, error: 'elenco utenti riservato allo staff' }, 403);
  }
  const state = db();
  return json({
    ok: true,
    users: state.users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      status_tier: u.status_tier,
      xp_points: u.xp_points,
      referral_code: u.referral_code,
    })),
  });
}
