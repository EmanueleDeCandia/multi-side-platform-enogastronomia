// Wave 1 del piano marketing: MF-06 premio di benvenuto 10%, MF-03 presenza
// (PIN giornaliero, claim da tavolo, attribuzione staff), MF-10 metriche estese.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  claimOnsiteFromTable,
  castVote,
  demoUsers,
  grantWelcomeReward,
  marketingMetrics,
  registerWithReferral,
  resolveBookingBenefit,
  staffAttribution,
  venueDailyPin,
} from '../src/lib/service';
import { VOUCHER_TTL_DAYS, dailyPin, signToken } from '../src/lib/domain';
import type { RewardVoucher } from '../src/lib/types';

const state = () => buildSeed();
const DAY = 24 * 60 * 60 * 1000;
const PIN_VENUE = 'v_bellini';

describe('MF-06 — premio di benvenuto 10%', () => {
  it('viene emesso al primo voto dell’invitato, con scadenza a 60 giorni', () => {
    const s = state();
    const reg = registerWithReferral(s, {
      name: 'Benvenuto Dieci',
      email: 'welcome10@test.it',
      referralCode: 'VOTANT',
      deviceId: 'dev-w10',
    });
    assert.equal(reg.edge?.status, 'pending');
    castVote(s, reg.user!, 'r_calcioni', 'dev-w10');
    const voucher = s.vouchers.find((v) => v.user_id === reg.user!.id && v.reward_type === 'welcome_10_percent');
    assert.ok(voucher, 'il premio di benvenuto deve esistere dopo la validazione');
    assert.equal(voucher!.value_pct, 10);
    assert.equal(VOUCHER_TTL_DAYS.welcome_10_percent, 60);
    const ttlDays = (new Date(voucher!.expires_at!).getTime() - Date.now()) / DAY;
    assert.ok(ttlDays > 59 && ttlDays <= 60.1, `ttl inatteso: ${ttlDays}`);
  });

  it('non viene emesso se il referral non è validato', () => {
    const s = state();
    const reg = registerWithReferral(s, {
      name: 'Solo Iscritto',
      email: 'no-welcome@test.it',
      referralCode: 'VOTANT',
      deviceId: 'dev-nw',
    });
    assert.equal(grantWelcomeReward(s, reg.user!), null);
    assert.equal(s.vouchers.filter((v) => v.user_id === reg.user!.id && v.reward_type === 'welcome_10_percent').length, 0);
  });

  it('resta unico anche dopo più voti e più tentativi', () => {
    const s = state();
    const reg = registerWithReferral(s, {
      name: 'Vota Due Volte',
      email: 'welcome-once@test.it',
      referralCode: 'VOTANT',
      deviceId: 'dev-wo',
    });
    castVote(s, reg.user!, 'r_calcioni', 'dev-wo');
    castVote(s, reg.user!, 'r_vincisgrassi', 'dev-wo');
    grantWelcomeReward(s, reg.user!);
    const welcome = s.vouchers.filter((v) => v.user_id === reg.user!.id && v.reward_type === 'welcome_10_percent');
    assert.equal(welcome.length, 1);
  });

  it('il 20% ha priorità sul 10% e su una prenotazione si applica un solo premio', () => {
    const s = state();
    const amb = s.users.find((u) => u.id === 'u_ambasciatore')!;
    const welcome: RewardVoucher = {
      id: 'vou_test_welcome',
      user_id: amb.id,
      venue_id: null,
      reward_type: 'welcome_10_percent',
      qr_token: 'tok_test_welcome',
      status: 'issued',
      issued_at: new Date().toISOString(),
      redeemed_at: null,
      expires_at: new Date(Date.now() + 30 * DAY).toISOString(),
      used_on_booking_id: null,
      value_pct: 10,
      campaign_id: null,
      experiment_variant: null,
    };
    s.vouchers.push(welcome);
    const exp = s.experiences.find((e) => e.id === 'exp_1')!;
    const benefit = resolveBookingBenefit(s, amb, exp, 1);
    const base = exp.price_eur;
    assert.equal(benefit.voucher?.reward_type, 'discount_20_percent');
    assert.equal(benefit.discount, Math.round(base * 0.2 * 100) / 100);
    assert.notEqual(benefit.discount, Math.round(base * 0.3 * 100) / 100);
    assert.equal(benefit.amount, Math.round((base - benefit.discount) * 100) / 100);
  });

  it('senza premi il motivo è esplicito', () => {
    const s = state();
    const plain = s.users.find((u) => u.id === 'u_pend_1')!;
    const exp = s.experiences.find((e) => e.id === 'exp_1')!;
    const benefit = resolveBookingBenefit(s, plain, exp, 1);
    assert.equal(benefit.discount, 0);
    assert.equal(benefit.reason, 'nessun premio');
  });
});

describe('MF-03 — PIN giornaliero e attribuzione in presenza', () => {
  it('il PIN è stabile nella giornata, a 6 caratteri, e cambia il giorno dopo', () => {
    const today = dailyPin(PIN_VENUE);
    assert.match(today, /^[0-9A-F]{6}$/);
    assert.equal(dailyPin(PIN_VENUE), today);
    const tomorrow = dailyPin(PIN_VENUE, new Date(Date.now() + DAY));
    assert.notEqual(today, tomorrow);
    assert.notEqual(dailyPin('v_offida'), today);
  });

  it('solo owner e admin vedono il PIN', () => {
    const s = state();
    const ok = venueDailyPin(s, PIN_VENUE, 'u_ristoratore');
    assert.equal(ok.ok, true);
    assert.equal(ok.ok === true ? ok.pin : '', dailyPin(PIN_VENUE));
    assert.equal(venueDailyPin(s, PIN_VENUE, 'u_chef').ok, false);
    assert.equal(venueDailyPin(s, 'v_missing', 'u_admin').ok, false);
  });

  it('PIN errato rifiuta l’attribuzione, PIN corretto la conferma', () => {
    const s = state();
    const reg = registerWithReferral(s, {
      name: 'Cliente Tavolo',
      email: 'tavolo@test.it',
      deviceId: 'dev-tav',
    });
    const wrong = staffAttribution(s, 'u_ristoratore', PIN_VENUE, 'VOTANT', reg.user!.email, 'AAAAAA');
    assert.equal(wrong.ok, false);
    assert.match(wrong.ok === false ? wrong.reason ?? '' : '', /PIN/);

    const ok = staffAttribution(s, 'u_ristoratore', PIN_VENUE, 'VOTANT', reg.user!.email, dailyPin(PIN_VENUE));
    assert.equal(ok.ok, true);
    assert.equal(ok.ok === true ? ok.edge?.method : '', 'staff');
    assert.equal(ok.ok === true ? ok.edge?.attributed_venue_id : '', PIN_VENUE);
    assert.ok(ok.ok === true && ok.edge?.claim_confirmed_at, 'l’attribuzione staff è già confermata');
  });

  it('esclusa per chi non gestisce la struttura e per clienti già attribuiti', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Fuori', email: 'fuori@test.it', deviceId: 'dev-f' });
    assert.equal(
      staffAttribution(s, 'u_chef', PIN_VENUE, 'VOTANT', reg.user!.email, dailyPin(PIN_VENUE)).ok,
      false,
    );
    const attributed = s.users.find((u) => u.id === 'u_conv_1')!;
    const dup = staffAttribution(s, 'u_ristoratore', PIN_VENUE, 'VOTANT', attributed.email, dailyPin(PIN_VENUE));
    assert.equal(dup.ok, false);
    assert.match(dup.ok === false ? dup.reason ?? '' : '', /già attribuito/);
  });

  it('la finestra staff arriva a 180 giorni, oltre viene rifiutata', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Cliente Storico', email: 'storico@test.it', deviceId: 'dev-st' });
    reg.user!.created_at = new Date(Date.now() - 100 * DAY).toISOString();
    const ok = staffAttribution(s, 'u_ristoratore', PIN_VENUE, 'VOTANT', reg.user!.email, dailyPin(PIN_VENUE));
    assert.equal(ok.ok, true);

    const s2 = state();
    const old = registerWithReferral(s2, { name: 'Cliente Troppo Vecchio', email: 'vecchio@test.it', deviceId: 'dev-v2' });
    old.user!.created_at = new Date(Date.now() - 200 * DAY).toISOString();
    const ko = staffAttribution(s2, 'u_ristoratore', PIN_VENUE, 'VOTANT', old.user!.email, dailyPin(PIN_VENUE));
    assert.equal(ko.ok, false);
    assert.match(ko.ok === false ? ko.reason ?? '' : '', /180/);
  });

  it('il claim da tavolo richiede un token QR valido della struttura', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Da Tavolo', email: 'table@test.it', deviceId: 'dev-tb' });
    const bad = claimOnsiteFromTable(s, reg.user!, 'VOTANT', 'non-un-token');
    assert.equal(bad.ok, false);
    assert.match(bad.ok === false ? bad.reason ?? '' : '', /QR del tavolo/);

    const token = signToken({ kind: 'table_qr', venue_id: PIN_VENUE });
    const ok = claimOnsiteFromTable(s, reg.user!, 'VOTANT', token);
    assert.equal(ok.ok, true);
    assert.equal(ok.ok === true ? ok.edge?.method : '', 'staff');
    assert.equal(ok.ok === true ? ok.edge?.attributed_venue_id : '', PIN_VENUE);
  });
});

describe('MF-10 — metriche estese', () => {
  it('espone serie di 14 giorni, funnel ed eventi recenti', () => {
    const s = state();
    const metrics = marketingMetrics(s);
    assert.equal(metrics.series.length, 14);
    assert.deepEqual(Object.keys(metrics.series[0]).sort(), ['bookings', 'date', 'invites', 'validated']);
    for (const key of ['invites', 'validated', 'converted', 'bookings', 'rewardIssued', 'rewardUsed']) {
      assert.equal(typeof (metrics.funnel as unknown as Record<string, number>)[key], 'number', `funnel.${key}`);
    }
    assert.ok(metrics.events.total >= metrics.events.recent.length);
    assert.ok(metrics.events.recent.length <= 15);
    assert.ok(metrics.events.recent.every((e) => typeof e.type === 'string' && typeof e.at === 'string'));
  });

  it('gli eventi non contengono dati personali', () => {
    const s = state();
    registerWithReferral(s, { name: 'Privacy Test', email: 'privacy@test.it', referralCode: 'VOTANT', deviceId: 'dev-prv' });
    const metrics = marketingMetrics(s);
    const dump = JSON.stringify(metrics.events);
    assert.equal(dump.includes('privacy@test.it'), false);
    assert.equal(dump.includes('Privacy Test'), false);
  });
});

describe('Selettore demo — nessuna email', () => {
  it('demoUsers espone solo id, nome, ruolo, tier e codice', () => {
    const users = demoUsers(state());
    assert.ok(users.length > 0);
    for (const u of users) {
      assert.deepEqual(Object.keys(u).sort(), ['id', 'name', 'referral_code', 'role', 'status_tier']);
      assert.equal('email' in u, false);
    }
  });
});
