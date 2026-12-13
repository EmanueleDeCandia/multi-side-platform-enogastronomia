import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { updateNotificationSettings } from '@/lib/service';
import type { NotificationCategory } from '@/lib/types';

/** MF-09: opt-in per categoria e interruttore generale delle email. */
export async function PATCH(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  if (!body) return json({ ok: false, error: 'corpo della richiesta mancante' }, 400);
  const state = db();
  const categories: Partial<Record<NotificationCategory, boolean>> = {};
  for (const [key, value] of Object.entries(body.categories ?? {})) {
    if (['referral', 'rewards', 'bookings', 'campaigns'].includes(key) && typeof value === 'boolean') {
      categories[key as NotificationCategory] = value;
    }
  }
  const settings = updateNotificationSettings(state, user.id, {
    email_enabled: typeof body.email_enabled === 'boolean' ? body.email_enabled : undefined,
    categories,
  });
  return json({ ok: true, settings });
}
