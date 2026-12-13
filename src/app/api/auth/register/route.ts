import { db } from '@/lib/store';
import { clientIp, deviceId, json } from '@/lib/api';
import { registerWithReferral } from '@/lib/service';
import { rateLimit, tooMany } from '@/lib/ratelimit';

export async function POST(req: Request) {
  const limit = rateLimit(`register:${clientIp(req)}`, 10, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body?.name || !body?.email) return json({ ok: false, error: 'nome ed email obbligatori' }, 400);
  const state = db();
  const result = registerWithReferral(state, {
    name: body.name,
    email: body.email,
    referralCode: body.referral_code ?? body.ref,
    deviceId: deviceId(req),
    method: body.via === 'link' ? 'link' : 'manual',
  });
  if (!result.ok) return json(result, 409);
  return json(
    {
      ok: true,
      user: result.user,
      edge: result.edge ?? null,
      referralIssue: result.referralIssue ?? null,
      referrerName: result.referrerName ?? null,
    },
    201,
  );
}
