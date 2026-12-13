import { db, persistSoon } from '@/lib/store';
import { json } from '@/lib/api';

export async function GET() {
  return json({ ok: true, flags: db().flags });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.key) return json({ ok: false, error: 'key obbligatoria' }, 400);
  const state = db();
  const flag = state.flags.find((f) => f.key === body.key);
  if (!flag) return json({ ok: false, error: 'flag non trovato' }, 404);
  if (typeof body.enabled === 'boolean') flag.enabled = body.enabled;
  if (body.variant) flag.variant = body.variant;
  persistSoon(state);
  return json({ ok: true, flag });
}
