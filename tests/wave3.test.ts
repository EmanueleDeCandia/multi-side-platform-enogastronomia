// Wave 3 del piano marketing: MF-09 lifecycle/email — outbox, template,
// preferenze, promemoria di scadenza, alert budget campagna, centro notifiche.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  bookExperience,
  castVote,
  claimReferral,
  confirmReferralClaim,
  createCampaign,
  dispatchNotifications,
  getNotificationSettings,
  grantWelcomeReward,
  listNotifications,
  markNotificationsRead,
  notificationSummary,
  queueNotification,
  queueVoucherExpiryReminders,
  registerWithReferral,
  staffAttribution,
  updateNotificationSettings,
} from '../src/lib/service';
import { addDays, dailyPin } from '../src/lib/domain';
import type { NotificationKind } from '../src/lib/types';

const state = () => buildSeed();
const kinds: NotificationKind[] = [
  'claim_received',
  'claim_confirmed',
  'referral_validated',
  'welcome_reward',
  'voucher_expiring',
  'voucher_used',
  'booking_confirmed',
  'campaign_budget_alert',
];

const register = (s: ReturnType<typeof state>, name: string, ref?: string) =>
  registerWithReferral(s, {
    name,
    email: `${name.toLowerCase().replace(/\s+/g, '-')}@test.it`,
    referralCode: ref,
    deviceId: `dev-${name.toLowerCase().replace(/\s+/g, '-')}`,
  });

describe('MF-09 — outbox e template', () => {
  it('ogni tipo ha oggetto e testo italiano, senza emoji', () => {
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const kind of kinds) {
      const n = queueNotification(state(), {
        userId: 'u_votante',
        kind,
        dedupeKey: `probe:${kind}`,
        meta: { name: 'Marta R.', code: 'V0TANT', reward: 'sconto 20%', campaign: 'Festival', expires_at: addDays(new Date(), 3) },
      });
      assert.ok(n, `notifica mancante per ${kind}`);
      assert.ok(n!.subject.length > 10, `oggetto troppo corto per ${kind}`);
      assert.ok(n!.body.length > 30, `testo troppo corto per ${kind}`);
      assert.equal(emoji.test(n!.subject + n!.body), false, `emoji in ${kind}`);
    }
  });

  it('la stessa chiave non genera duplicati e il destinatario è l’account', () => {
    const s = state();
    const first = queueNotification(s, { userId: 'u_votante', kind: 'claim_received', dedupeKey: 'dup:1', meta: { name: 'X' } });
    const second = queueNotification(s, { userId: 'u_votante', kind: 'claim_received', dedupeKey: 'dup:1', meta: { name: 'X' } });
    assert.ok(first);
    assert.equal(second, null);
    assert.equal(first!.email, 'luca@example.it');
    assert.equal(first!.status, 'queued');
    assert.ok(s.marketingEvents.some((e) => e.type === 'email_queued'));
  });
});

describe('MF-09 — eventi che generano comunicazioni', () => {
  it('il claim avvisa il referrer, l’attribuzione staff no', () => {
    const s = state();
    const reg = register(s, 'Claim Nuovo');
    claimReferral(s, reg.user!, 'VOTANT');
    const toReferrer = s.notifications.filter((n) => n.user_id === 'u_votante' && n.kind === 'claim_received');
    assert.equal(toReferrer.length, 1);
    assert.match(toReferrer[0].subject, /Claim da Claim N\./);

    const s2 = state();
    const reg2 = register(s2, 'Staff Nuovo');
    const staff = staffAttribution(s2, 'u_ristoratore', 'v_bellini', 'VOTANT', reg2.user!.email, dailyPin('v_bellini'));
    assert.equal(staff.ok, true);
    assert.equal(s2.notifications.filter((n) => n.user_id === 'u_votante' && n.kind === 'claim_received').length, 0);
  });

  it('la conferma del claim avvisa l’invitato e il referrer quando si valida', () => {
    const s = state();
    const reg = register(s, 'Confermato');
    const claim = claimReferral(s, reg.user!, 'VOTANT');
    castVote(s, reg.user!, 'r_calcioni', reg.user!.device_id);
    confirmReferralClaim(s, claim.edge!.id, 'u_votante');

    const invited = s.notifications.find((n) => n.user_id === reg.user!.id && n.kind === 'claim_confirmed');
    assert.ok(invited, 'claim_confirmed all’invitato');
    assert.equal(invited!.status, 'queued');
    const validated = s.notifications.filter((n) => n.user_id === 'u_votante' && n.kind === 'referral_validated');
    assert.equal(validated.length, 1);
  });

  it('il voto valida e notifica una volta sola', () => {
    const s = state();
    const reg = register(s, 'Votante', 'VOTANT');
    castVote(s, reg.user!, 'r_calcioni', reg.user!.device_id);
    castVote(s, reg.user!, 'r_vincisgrassi', reg.user!.device_id);
    const validated = s.notifications.filter((n) => n.user_id === 'u_votante' && n.kind === 'referral_validated');
    assert.equal(validated.length, 1);
  });

  it('il premio di benvenuto avvisa l’invitato, con scadenza', () => {
    const s = state();
    const reg = register(s, 'Premiato', 'FESTA1');
    castVote(s, reg.user!, 'r_calcioni', reg.user!.device_id);
    const welcome = s.notifications.find((n) => n.user_id === reg.user!.id && n.kind === 'welcome_reward');
    assert.ok(welcome);
    // MF-12: il festival ha un esperimento A/B, quindi il valore dipende dalla variante.
    const voucher = s.vouchers.find((v) => v.user_id === reg.user!.id && v.reward_type === 'welcome_10_percent')!;
    assert.ok(voucher.value_pct >= 10 && voucher.value_pct <= 15);
    assert.match(welcome!.subject, new RegExp(`-${voucher.value_pct}%`));
    assert.match(welcome!.body, /scade il/);
  });

  it('la prenotazione conferma con il QR di presenza', () => {
    const s = state();
    const user = s.users.find((u) => u.id === 'u_conv_1')!;
    const res = bookExperience(s, user, 'exp_1', 1, 'onsite');
    assert.equal(res.ok, true);
    const note = s.notifications.find((n) => n.user_id === user.id && n.kind === 'booking_confirmed');
    assert.ok(note);
    assert.match(note!.body, /QR di presenza/);
    assert.match(note!.subject, /Prenotazione confermata/);
  });

  it('budget campagna oltre l’80% avvisa il referente una volta', () => {
    const s = state();
    const admin = s.users.find((u) => u.id === 'u_admin')!;
    const created = createCampaign(s, admin, {
      name: 'Campagna budget',
      kind: 'show',
      venueId: 'v_bellini',
      budgetEur: 5,
      rewardCap: 10,
    });
    assert.equal(created.ok, true);
    const campaign = created.ok === true ? created.campaign : null;
    assert.ok(campaign);

    const first = register(s, 'Budget Uno', campaign!.code);
    castVote(s, first.user!, 'r_calcioni', first.user!.device_id);
    bookExperience(s, first.user!, 'exp_1', 1, 'online'); // sconto 4,5 € su budget 5 € = 90%

    const second = register(s, 'Budget Due', campaign!.code);
    castVote(s, second.user!, 'r_calcioni', second.user!.device_id);

    const alerts = s.notifications.filter((n) => n.kind === 'campaign_budget_alert');
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].user_id, campaign!.referrer_user_id);
    assert.match(alerts[0].subject, /budget quasi esaurito/);
  });
});

describe('MF-09 — preferenze e invio', () => {
  it('opt-out sulla categoria: comunicazione soppressa e mai inviata', () => {
    const s = state();
    updateNotificationSettings(s, 'u_votante', { categories: { referral: false } });
    const reg = register(s, 'Opt Out');
    claimReferral(s, reg.user!, 'VOTANT');
    const suppressed = s.notifications.find((n) => n.user_id === 'u_votante' && n.kind === 'claim_received');
    assert.ok(suppressed);
    assert.equal(suppressed!.status, 'suppressed');
    dispatchNotifications(s);
    assert.equal(suppressed!.status, 'suppressed');
    assert.ok(s.marketingEvents.some((e) => e.type === 'email_suppressed'));
  });

  it('email disattivate: nessuna categoria passa', () => {
    const s = state();
    updateNotificationSettings(s, 'u_votante', { email_enabled: false });
    assert.equal(getNotificationSettings(s, 'u_votante').email_enabled, false);
    queueNotification(s, { userId: 'u_votante', kind: 'referral_validated', dedupeKey: 'off:1', meta: { name: 'A' } });
    assert.equal(s.notifications.filter((n) => n.user_id === 'u_votante' && n.status === 'queued').length, 0);
  });

  it('il dispatch consegna la coda una volta sola e resta idempotente', () => {
    const s = state();
    const reg = register(s, 'Da Inviare', 'VOTANT');
    castVote(s, reg.user!, 'r_calcioni', reg.user!.device_id);
    const pending = s.notifications.filter((n) => n.status === 'queued');
    assert.ok(pending.length >= 2);
    const first = dispatchNotifications(s);
    assert.equal(first.sent, pending.length);
    assert.equal(first.pending, 0);
    const second = dispatchNotifications(s);
    assert.equal(second.sent, 0);
    assert.ok(s.notifications.filter((n) => n.status === 'sent').every((n) => n.sent_at));
    assert.ok(s.marketingEvents.some((e) => e.type === 'email_sent'));
  });

  it('le preferenze ignorano categorie sconosciute e valori non booleani', () => {
    const s = state();
    updateNotificationSettings(s, 'u_votante', { categories: { referral: false, sconosciuta: true } as never });
    const settings = getNotificationSettings(s, 'u_votante');
    assert.equal(settings.categories.referral, false);
    assert.equal(settings.categories.rewards, true);
    assert.equal('sconosciuta' in settings.categories, false);
  });
});

describe('MF-09 — promemoria e centro notifiche', () => {
  it('il promemoria di scadenza parte una volta sola, solo entro 7 giorni', () => {
    const s = state();
    const voucher = s.vouchers.find((v) => v.id === 'vou_1')!;
    voucher.expires_at = addDays(new Date(), 3);
    assert.equal(queueVoucherExpiryReminders(s), 1);
    assert.equal(queueVoucherExpiryReminders(s), 0);
    const reminder = s.notifications.find((n) => n.kind === 'voucher_expiring' && n.user_id === voucher.user_id);
    assert.ok(reminder);
    assert.match(reminder!.body, /Prenota un’esperienza|Prenota un'esperienza/);

    const far = s.vouchers.find((v) => v.id === 'vou_3')!;
    far.expires_at = addDays(new Date(), 120);
    assert.equal(queueVoucherExpiryReminders(s), 0);
  });

  it('il centro notifiche mostra solo le proprie, con riepilogo e letture', () => {
    const s = state();
    const mine = listNotifications(s, 'u_ambasciatore');
    assert.ok(mine.length >= 2);
    assert.ok(mine.every((n) => n.user_id === 'u_ambasciatore'));
    assert.ok(mine[0].kind_label.length > 0);

    const summary = notificationSummary(s, 'u_ambasciatore');
    assert.equal(summary.total, mine.length);
    assert.equal(summary.sent + summary.queued + summary.suppressed, summary.total);

    const otherUnread = s.notifications.filter((n) => n.user_id === 'u_chef' && !n.read_at).length;
    const marked = markNotificationsRead(s, 'u_ambasciatore');
    assert.ok(marked >= 1);
    assert.equal(notificationSummary(s, 'u_ambasciatore').unread, 0);
    assert.equal(s.notifications.filter((n) => n.user_id === 'u_chef' && !n.read_at).length, otherUnread);
  });

  it('il filtro per categoria restituisce solo quella categoria', () => {
    const s = state();
    const rewards = listNotifications(s, 'u_ambasciatore', { category: 'rewards' });
    assert.ok(rewards.every((n) => n.category === 'rewards'));
  });
});
