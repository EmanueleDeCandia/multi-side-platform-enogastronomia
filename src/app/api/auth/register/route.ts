import { db } from '@/lib/store';
import { deviceId, json } from '@/lib/api';
import { registerWithReferral } from '@/lib/service';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.name || !body?.email) return json({ ok: false, error: 'nome ed email obbligatori' }, 400);
  const state = db();
  const result = registerWithReferral(state, {
    name: body.name,
    email: body.email,
    referralCode: body.referral_code ?? body.ref,
    deviceId: deviceId(req),
  });
  if (!result.ok) return json(result, 409);
  return json({ ok: true, user: result.user, edge: result.edge }, 201);
}
