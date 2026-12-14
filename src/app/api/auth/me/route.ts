import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { accountContext } from '@/lib/authz';

/** Identità e permessi dell'account corrente: base per header e pagine riservate. */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  return json({
    ok: true,
    user: {
      id: user.id,
      name: user.name,
      role: user.role,
      status_tier: user.status_tier,
      referral_code: user.referral_code,
    },
    access: accountContext(state, user),
  });
}
