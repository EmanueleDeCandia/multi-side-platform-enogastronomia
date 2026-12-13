// Wave 0 del piano marketing: MF-01 codice robusto, MF-02 claim,
// MF-04 attribuzione prenotazioni, MF-05 motore premi unico, MF-11 rate limit.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  bookExperience,
  claimReferral,
  confirmReferralClaim,
  expireVouchers,
  listClaims,
  marketingMetrics,
  registerWithReferral,
  resolveBookingBenefit,
  resolveReferralCode,
  attributedRevenue,
  castVote,
} from '../src/lib/service';
import {
  normalizeReferralCode,
  newReferralCode,
  maskName,
  redeemVoucher,
} from '../src/lib/domain';
import { rateLimit } from '../src/lib/ratelimit';

const state = () => buildSeed();

describe('MF-01 — codice invito robusto', () => {
  it('normalizza minuscole, spazi e trattini', () => {
    assert.equal(normalizeReferralCode(' votant '), 'V0TANT');
    assert.equal(normalizeReferralCode('VOT-ANT'), 'V0TANT');
    assert.equal(normalizeReferralCode('v0tant'), 'V0TANT');
  });

  it('registra con codice minuscolo e attribuisce il referral', () => {
    const s = state();
    const r = registerWithReferral(s, { name: 'Luca Basso', email: 'lb@test.it', referralCode: 'votant', deviceId: 'dev-lb' });
    assert.equal(r.ok, true);
    assert.ok(r.edge, 'il codice minuscolo deve attribuire');
    assert.equal(r.edge!.status, 'pending');
    assert.equal(r.edge!.method, 'manual');
  });

  it('codice inesistente: iscrizione ok, edge assente, problema esplicito', () => {
    const s = state();
    const r = registerWithReferral(s, { name: 'Errore', email: 'err@test.it', referralCode: 'ZZZZZZZZ', deviceId: 'dev-err' });
    assert.equal(r.ok, true);
    assert.equal(r.edge, undefined);
    assert.equal(r.referralIssue, 'not_found');
  });

  it('il link di invito imposta il metodo link', () => {
    const s = state();
    const r = registerWithReferral(s, { name: 'Da Link', email: 'link@test.it', referralCode: 'VOTANT', deviceId: 'dev-link', method: 'link' });
    assert.equal(r.edge?.method, 'link');
  });

  it('i codici generati usano l’alfabeto non ambiguo, 8 caratteri e sono unici', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const c = newReferralCode([...codes]);
      assert.equal(c.length, 8);
      assert.match(c, /^[0-9A-HJKMNP-TV-Z]{8}$/);
      codes.add(c);
    }
    assert.equal(codes.size, 50);
  });

  it('il lookup pubblico mostra il nome abbreviato e rifiuta codici corti', () => {
    const s = state();
    const found = resolveReferralCode(s, 'votant');
    assert.equal(found.valid, true);
    assert.equal(found.referrerName, maskName('Luca Moretti'));
    assert.equal(resolveReferralCode(s, 'AB').valid, false);
    assert.equal(resolveReferralCode(s, 'ZZZZZZZZ').valid, false);
  });
});

describe('MF-02 — claim post-iscrizione', () => {
  it('iscritto senza codice può fare claim entro la finestra', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Senza Codice', email: 'sc@test.it', deviceId: 'dev-sc' });
    const res = claimReferral(s, reg.user!, 'votant');
    assert.equal(res.ok, true);
    assert.equal(res.edge?.method, 'claim');
    assert.equal(res.edge?.claim_confirmed_at, null);
    assert.equal(reg.user!.created_at !== undefined, true);
    assert.match(res.referrerName ?? '', /Luca M\./);
  });

  it('claim scaduto oltre i 14 giorni', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Vecchio', email: 'old@test.it', deviceId: 'dev-old' });
    reg.user!.created_at = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    const res = claimReferral(s, reg.user!, 'VOTANT');
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /scaduta/);
  });

  it('un solo claim: il secondo è rifiutato', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Doppio', email: 'dbl@test.it', deviceId: 'dev-dbl' });
    claimReferral(s, reg.user!, 'VOTANT');
    const again = claimReferral(s, reg.user!, 'CARISM');
    assert.equal(again.ok, false);
  });

  it('claim dal dispositivo del referrer rifiutato', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Stesso Device', email: 'sd@test.it', deviceId: 'dev_u_votante' });
    const res = claimReferral(s, reg.user!, 'VOTANT');
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /dispositivo/);
  });

  it('il voto prima della conferma non valida il claim', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Vota Subito', email: 'vs@test.it', deviceId: 'dev-vs' });
    const claim = claimReferral(s, reg.user!, 'VOTANT');
    castVote(s, reg.user!, 'r_calcioni', 'dev-vs');
    assert.equal(claim.edge!.status, 'pending');
  });

  it('la conferma del referrer valida il claim se l’invitato ha già votato', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Confermato', email: 'cf@test.it', deviceId: 'dev-cf' });
    const claim = claimReferral(s, reg.user!, 'VOTANT');
    castVote(s, reg.user!, 'r_calcioni', 'dev-cf');
    const res = confirmReferralClaim(s, claim.edge!.id, 'u_votante');
    assert.equal(res.ok, true);
    assert.equal(res.validated, true);
    assert.equal(claim.edge!.status, 'validated');
    assert.ok(claim.edge!.claim_confirmed_at);
  });

  it('la conferma da un altro utente è rifiutata', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Altro', email: 'al@test.it', deviceId: 'dev-al' });
    const claim = claimReferral(s, reg.user!, 'VOTANT');
    const res = confirmReferralClaim(s, claim.edge!.id, 'u_chef');
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /non tuo/);
  });

  it('il referrer vede i claim ricevuti con nome abbreviato', () => {
    const s = state();
    const claims = listClaims(s, 'u_ambasciatore');
    assert.ok(claims.length >= 1);
    assert.ok(claims.some((c) => !c.confirmed));
    assert.ok(claims.every((c) => !c.referred_name.includes('in attesa di voto')));
  });
});

describe('MF-04 — attribuzione delle prenotazioni', () => {
  it('la prenotazione di un utente attribuito finisce sul referrer', () => {
    const s = state();
    const conv = s.users.find((u) => u.id === 'u_conv_1')!;
    const before = attributedRevenue(s, 'u_chef');
    assert.equal(before.revenue, 95, 'il seed contiene una prenotazione attribuita');
    const res = bookExperience(s, conv, 'exp_2', 1, 'onsite');
    assert.equal(res.ok, true);
    assert.equal(res.booking?.attributed_referrer_id, 'u_chef');
    assert.ok(res.booking?.referral_edge_id);
    const after = attributedRevenue(s, 'u_chef');
    assert.equal(after.revenue, 95 + 60);
    assert.equal(after.bookings, before.bookings + 1);
  });

  it('chi non è attribuito prenota senza referrer', () => {
    const s = state();
    const free = s.users.find((u) => u.id === 'u_pend_2')!;
    const res = bookExperience(s, free, 'exp_1', 1, 'onsite');
    assert.equal(res.booking?.attributed_referrer_id, null);
  });

  it('le metriche separano i canali e calcolano la conversione', () => {
    const s = state();
    const m = marketingMetrics(s);
    assert.ok(m.totals.invites >= 34);
    assert.ok(m.totals.revenue >= 95);
    const staff = m.channels.find((c) => c.channel === 'staff');
    assert.ok(staff, 'canale staff presente nel seed');
    assert.equal(staff!.revenue, 95);
    assert.equal(staff!.convertedInvites, 1);
    assert.ok(staff!.conversionRate <= 100, 'conversione non può superare il 100%');
    const claim = m.channels.find((c) => c.channel === 'claim');
    assert.ok(claim);
    assert.equal(claim!.conversionRate, 0);
  });
});

describe('MF-05 — motore premi unico', () => {
  it('il voucher 20% si consuma alla prenotazione', () => {
    const s = state();
    const amb = s.users.find((u) => u.id === 'u_ambasciatore')!;
    const res = bookExperience(s, amb, 'exp_3', 1, 'online');
    assert.equal(res.ok, true);
    assert.equal(res.accreditation?.amount_eur, 144);
    const voucher = s.vouchers.find((v) => v.user_id === 'u_ambasciatore' && v.reward_type === 'discount_20_percent')!;
    assert.equal(voucher.status, 'redeemed');
    assert.equal(voucher.used_on_booking_id, res.booking!.id);
  });

  it('nessun doppio sconto: la seconda prenotazione è a prezzo pieno', () => {
    const s = state();
    const amb = s.users.find((u) => u.id === 'u_ambasciatore')!;
    bookExperience(s, amb, 'exp_3', 1, 'online');
    const second = bookExperience(s, amb, 'exp_2', 1, 'onsite');
    assert.equal(second.ok, true);
    assert.equal(second.accreditation?.discount_eur, 0);
    assert.equal(second.accreditation?.amount_eur, 60);
  });

  it('voucher scaduto non applica lo sconto', () => {
    const s = state();
    const amb = s.users.find((u) => u.id === 'u_ambasciatore')!;
    const vou = s.vouchers.find((v) => v.user_id === 'u_ambasciatore' && v.reward_type === 'discount_20_percent')!;
    vou.expires_at = '2025-01-01T00:00:00.000Z';
    const benefit = resolveBookingBenefit(s, amb, s.experiences.find((e) => e.id === 'exp_1')!, 1);
    assert.equal(benefit.discount, 0);
    assert.equal(benefit.voucher, null);
    assert.equal(vou.status, 'expired');
  });

  it('expireVouchers marca solo i premi scaduti ancora emessi', () => {
    const s = state();
    const vou = s.vouchers.find((v) => v.id === 'vou_4')!;
    vou.expires_at = '2020-01-01T00:00:00.000Z';
    const expired = expireVouchers(s);
    assert.ok(expired >= 1);
    assert.equal(vou.status, 'expired');
    assert.equal(s.vouchers.find((v) => v.id === 'vou_1')!.status, 'issued');
  });

  it('il voucher emesso in struttura resta riscattabile una volta sola', () => {
    const s = state();
    const vou = s.vouchers.find((v) => v.id === 'vou_2')!;
    assert.equal(redeemVoucher(s.vouchers, vou.qr_token, 'v_bellini').ok, true);
    assert.equal(redeemVoucher(s.vouchers, vou.qr_token, 'v_bellini').ok, false);
  });

  it('gli eventi di funnel registrano consumo del premio e attribuzione', () => {
    const s = state();
    const amb = s.users.find((u) => u.id === 'u_ambasciatore')!;
    const conv = s.users.find((u) => u.id === 'u_conv_1')!;
    bookExperience(s, amb, 'exp_3', 1, 'online');
    bookExperience(s, conv, 'exp_2', 1, 'onsite');
    assert.ok(s.marketingEvents.some((e) => e.type === 'voucher_redeemed'));
    assert.ok(s.marketingEvents.some((e) => e.type === 'booking_attributed'));
    assert.ok(s.marketingEvents.some((e) => e.type === 'booking_created'));
  });
});

describe('MF-11 — rate limiting', () => {
  it('blocca dopo il limite e riporta il retry', () => {
    const key = `test-${Math.random()}`;
    for (let i = 0; i < 3; i += 1) assert.equal(rateLimit(key, 3, 60_000).ok, true);
    const blocked = rateLimit(key, 3, 60_000);
    assert.equal(blocked.ok, false);
    assert.ok(blocked.retryAfterSec >= 1);
  });

  it('chiavi diverse non si influenzano', () => {
    const a = `a-${Math.random()}`;
    const b = `b-${Math.random()}`;
    rateLimit(a, 1, 60_000);
    assert.equal(rateLimit(a, 1, 60_000).ok, false);
    assert.equal(rateLimit(b, 1, 60_000).ok, true);
  });
});
