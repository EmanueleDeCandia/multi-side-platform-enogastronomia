import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { bookExperience } from '@/lib/service';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta per prenotare' }, 401);
  const body = await req.json().catch(() => ({}));
  const state = db();
  const payment = body?.payment === 'online' ? 'online' : 'onsite';
  const result = bookExperience(
    state,
    user,
    id,
    Number(body?.seats) > 0 ? Number(body.seats) : 1,
    payment,
  );
  if (!result.ok) return json(result, 409);
  return json({
    ok: true,
    booking: result.booking,
    // Se idoneo, l'accredito nasce dalla prenotazione e porta il QR community
    accreditation: result.accreditation ?? null,
    eligibility: result.eligibility ?? null,
    user,
  });
}
