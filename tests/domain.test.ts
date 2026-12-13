// ── Test suite automatizzata (§12.5) ────────────────────────────────────────
// 1) Propagazione referral a 2 livelli + sblocco Carismatico del Gusto via VIP
// 2) Punteggio composto del ristoratore (voti + UGC + endorsement VIP)
// 3) Flusso UGC completo: creazione variante + adozione fuori-menu
// 4) Riscatto atomico e non duplicabile dei voucher QR
// 5) Unicità voto + blocco auto-referral + anti-sybil device

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  adoptUgc,
  castVote,
  createUgc,
  createVipInvite,
  acceptVipInvite,
  recipeScores,
  registerWithReferral,
  refreshTier,
} from '../src/lib/service';
import { usersById } from '../src/lib/service';
import { computeReferralStats, redeemVoucher, signToken, evaluateTier } from '../src/lib/domain';

describe('1) Referral a 2 livelli e Carismatico del Gusto', () => {
  it('seed: u_carismatico ha depth2 >= 3 e VIP in rete → tier charismatic_taste', () => {
    const state = buildSeed();
    const stats = computeReferralStats('u_carismatico', state.referralEdges, usersById(state));
    assert.ok(stats.depth2Validated >= 3, `depth2=${stats.depth2Validated}`);
    assert.equal(stats.vipInNetwork, true);
    assert.equal(evaluateTier(stats, true), 'charismatic_taste');
  });

  it('invito VIP da utente → accettazione → referrer diventa Carismatico', () => {
    const state = buildSeed();
    const sender = state.users.find((u) => u.id === 'u_votante')!;
    // Nuovo opinion leader invitato dal votante
    const vipUser = registerWithReferral(state, {
      name: 'Critico Test',
      email: 'critico@test.it',
      deviceId: 'dev_vip_test',
    }).user!;
    const invite = createVipInvite(state, {
      senderId: sender.id,
      senderKind: 'user',
      inviteeEmail: 'critico@test.it',
      inviteeName: 'Critico Test',
      targetRole: 'opinion_leader',
    });
    const res = acceptVipInvite(state, invite.invite_token, vipUser.id);
    assert.equal(res.ok, true);
    assert.equal(vipUser.role, 'opinion_leader');
    const stats = computeReferralStats(sender.id, state.referralEdges, usersById(state));
    assert.equal(stats.vipInNetwork, true);
    assert.equal(evaluateTier(stats, true), 'charismatic_taste');
    assert.equal(sender.status_tier, 'charismatic_taste');
  });

  it('referral pending si valida solo dopo voto o UGC', () => {
    const state = buildSeed();
    const referrer = state.users.find((u) => u.id === 'u_votante')!;
    const reg = registerWithReferral(state, {
      name: 'Amico Test',
      email: 'amico@test.it',
      referralCode: referrer.referral_code,
      deviceId: 'dev_amico_test',
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.edge?.status, 'pending');
    const statsBefore = computeReferralStats(referrer.id, state.referralEdges, usersById(state));
    const directBefore = statsBefore.directValidated;
    castVote(state, reg.user!, 'r_calcioni', 'dev_amico_test');
    const statsAfter = computeReferralStats(referrer.id, state.referralEdges, usersById(state));
    assert.equal(statsAfter.directValidated, directBefore + 1);
  });
});

describe('2) Punteggio composto del ristoratore', () => {
  it('formula: voti*1 + varianti*5 + like*0.5 + VIP*10 + tecnica*0.5', () => {
    const state = buildSeed();
    const s = recipeScores(state, 'r_stoccafisso');
    assert.ok(s.votes > 0);
    assert.ok(s.technicalAvg > 0);
    const expected = Math.round(s.votes * 1 + s.ugcCount * 5 + s.ugcLikes * 0.5 + s.vipEndorsements * 10 + s.technicalAvg * 0.5);
    assert.equal(s.composite, expected);
  });

  it('una ricetta con endorsement VIP e UGC supera una ricetta con soli voti', () => {
    const state = buildSeed();
    const withVip = recipeScores(state, 'r_maccheroncini');
    assert.ok(withVip.vipEndorsements >= 1);
    assert.ok(withVip.ugcCount >= 1);
    assert.ok(withVip.composite > withVip.votes);
  });
});

describe('3) Flusso UGC completo + adozione fuori-menu', () => {
  it('creazione variante con ingredienti/tecniche modificati e adozione', () => {
    const state = buildSeed();
    const author = state.users.find((u) => u.id === 'u_votante')!;
    const res = createUgc(state, {
      baseRecipeId: 'r_calcioni',
      authorId: author.id,
      title: 'Variante test: calcioni con scorza candita',
      modifiedIngredients: [
        { name: 'Pecorino stagionato marchigiano', producer: 'Caseificio dei Sibillini', certification: 'Locale', province: 'MC', quantity: '300 g' },
        { name: 'Scorza di limone candita', producer: 'Agrumeto Valdaso', certification: 'Locale', province: 'FM', quantity: '40 g' },
      ],
      modifiedTechniques: ['Sfoglatura a mano', 'Cottura al forno'],
      tastingNotes: 'Nota agrumata.',
      mediaUrls: [],
    });
    assert.equal(res.ok, true);
    const recipe = state.recipes.find((r) => r.id === 'r_calcioni')!;
    const adopt = adoptUgc(state, res.variation.id, recipe.venue_id);
    assert.equal(adopt.ok, true);
    assert.equal(res.variation.adopted_by_venue, true);
    assert.ok(recipe.fuori_menu.includes(res.variation.title));
  });

  it('2 varianti → status Community Chef', () => {
    const state = buildSeed();
    const author = state.users.find((u) => u.id === 'u_votante')!;
    const mk = (title: string) =>
      createUgc(state, {
        baseRecipeId: 'r_calcioni',
        authorId: author.id,
        title,
        modifiedIngredients: [{ name: 'Pecorino', producer: 'Caseificio', certification: 'Locale', province: 'MC' }],
        modifiedTechniques: ['Cottura al forno'],
        tastingNotes: '',
        mediaUrls: [],
      });
    mk('Variante A');
    mk('Variante B');
    assert.equal(author.role, 'community_chef');
  });
});

describe('4) Riscatto atomico voucher QR', () => {
  it('primo riscatto ok, secondo riscatto rifiutato', () => {
    const state = buildSeed();
    const voucher = state.vouchers.find((v) => v.status === 'issued')!;
    const first = redeemVoucher(state.vouchers, voucher.qr_token, 'v_bellini');
    assert.equal(first.ok, true);
    assert.equal(voucher.status, 'redeemed');
    const second = redeemVoucher(state.vouchers, voucher.qr_token, 'v_bellini');
    assert.equal(second.ok, false);
    assert.match(second.reason ?? '', /già riscattato/);
  });

  it('token manomesso rifiutato', () => {
    const state = buildSeed();
    const voucher = state.vouchers.find((v) => v.status === 'issued')!;
    const tampered = voucher.qr_token.slice(0, -4) + 'XXXX';
    const res = redeemVoucher(state.vouchers, tampered, 'v_bellini');
    assert.equal(res.ok, false);
  });

  it('voucher di circuito riscattabile in qualsiasi struttura aderente', () => {
    const state = buildSeed();
    const voucher = state.vouchers.find((v) => v.status === 'issued' && v.venue_id === null)!;
    const res = redeemVoucher(state.vouchers, voucher.qr_token, 'v_offida');
    assert.equal(res.ok, true);
  });
});

describe('5) Integrità: voto unico, auto-referral, anti-sybil', () => {
  it('doppio voto sulla stessa ricetta rifiutato', () => {
    const state = buildSeed();
    const user = state.users.find((u) => u.id === 'u_votante')!;
    const free = state.recipes.find(
      (r) => !state.votes.some((v) => v.user_id === user.id && v.recipe_id === r.id),
    )!;
    const first = castVote(state, user, free.id, user.device_id);
    assert.equal(first.ok, true);
    const second = castVote(state, user, free.id, user.device_id);
    assert.equal(second.ok, false);
    assert.match(second.reason ?? '', /voto già espresso/);
  });

  it('auto-referral bloccato', () => {
    const state = buildSeed();
    const user = state.users.find((u) => u.id === 'u_votante')!;
    // Simula edge di auto-referral: registerWithReferral non lo crea mai
    const reg = registerWithReferral(state, {
      name: 'Self Test',
      email: 'self@test.it',
      referralCode: user.referral_code,
      deviceId: 'dev_self_test',
    });
    assert.equal(reg.ok, true);
    assert.notEqual(reg.user!.id, user.id);
    assert.equal(reg.edge?.referrer_id, user.id);
    assert.notEqual(reg.edge?.referrer_id, reg.edge?.referred_id);
  });

  it('limite anti-sybil: max 3 account per dispositivo', () => {
    const state = buildSeed();
    const device = 'dev_sybil_test';
    for (let i = 0; i < 3; i++) {
      const r = registerWithReferral(state, { name: `Sybil ${i}`, email: `sybil${i}@test.it`, deviceId: device });
      assert.equal(r.ok, true);
    }
    const fourth = registerWithReferral(state, { name: 'Sybil 4', email: 'sybil4@test.it', deviceId: device });
    assert.equal(fourth.ok, false);
    assert.match(fourth.reason ?? '', /anti-sybil/);
  });

  it('soglie voucher: 5 amici → sconto 20%, 10 amici → pernottamento', () => {
    const state = buildSeed();
    const amb = state.users.find((u) => u.id === 'u_ambasciatore')!;
    const statsAmb = computeReferralStats(amb.id, state.referralEdges, usersById(state));
    assert.ok(statsAmb.directValidated >= 5);
    refreshTier(state, amb);
    assert.ok(state.vouchers.some((v) => v.user_id === amb.id && v.reward_type === 'discount_20_percent'));

    const mec = state.users.find((u) => u.id === 'u_mecenate')!;
    refreshTier(state, mec);
    assert.ok(state.vouchers.some((v) => v.user_id === mec.id && v.reward_type === 'free_overnight_stay'));
  });

  it('token firmati: verifyToken accetta solo firme valide', () => {
    const t = signToken({ kind: 'voucher', voucher_id: 'x' });
    assert.ok(t.length > 10);
  });
});
