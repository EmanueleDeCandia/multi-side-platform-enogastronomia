import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { redeemVoucher } from '@/lib/domain';
import { persistSoon } from '@/lib/store';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.qr_token || !body?.venue_id) return json({ ok: false, error: 'qr_token e venue_id obbligatori' }, 400);
  const state = db();
  const result = redeemVoucher(state.vouchers, body.qr_token, body.venue_id);
  if (!result.ok) return json(result, 409);
  persistSoon(state);
  return json({ ok: true, voucher: result.voucher });
}
