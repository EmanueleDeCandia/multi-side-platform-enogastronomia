import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import {
  getNotificationSettings,
  listNotifications,
  notificationSummary,
  queueVoucherExpiryReminders,
} from '@/lib/service';
import { NOTIFICATION_CATEGORY_LABELS, NOTIFICATION_KINDS } from '@/lib/service';
import type { NotificationCategory } from '@/lib/types';

/** MF-09: centro notifiche dell'utente (outbox email, stato di consegna e letture). */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  // Promemoria di scadenza: valutati in lettura, con dedupe per voucher.
  queueVoucherExpiryReminders(state);
  const url = new URL(req.url);
  const category = url.searchParams.get('category');
  const filterCategory = category && category in NOTIFICATION_CATEGORY_LABELS ? (category as NotificationCategory) : null;
  return json({
    ok: true,
    notifications: listNotifications(state, user.id, { category: filterCategory }),
    settings: getNotificationSettings(state, user.id),
    summary: notificationSummary(state, user.id),
    kinds: NOTIFICATION_KINDS,
    categories: NOTIFICATION_CATEGORY_LABELS,
  });
}
