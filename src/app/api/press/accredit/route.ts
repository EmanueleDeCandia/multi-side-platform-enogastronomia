import { db, persistSoon } from '@/lib/store';
import { json } from '@/lib/api';
import { newId } from '@/lib/domain';
import type { Role } from '@/lib/types';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.name || !body?.email || !body?.role) return json({ ok: false, error: 'nome, email e ruolo obbligatori' }, 400);
  const allowed: Role[] = ['opinion_leader', 'pro_chef', 'press_critic'];
  if (!allowed.includes(body.role)) return json({ ok: false, error: 'ruolo non valido per accreditamento' }, 400);
  const state = db();
  if (state.users.some((u) => u.email.toLowerCase() === body.email.toLowerCase())) {
    return json({ ok: false, error: 'email già registrata' }, 409);
  }
  const user = {
    id: newId('u'),
    name: body.name,
    email: body.email,
    role: body.role as Role,
    referral_code: Math.random().toString(16).slice(2, 8).toUpperCase(),
    xp_points: 0,
    status_tier: null,
    device_id: req.headers.get('x-device-id') ?? 'dev_browser',
    email_verified: true,
    created_at: new Date().toISOString(),
  };
  state.users.push(user);
  persistSoon(state);
  return json({ ok: true, user }, 201);
}
