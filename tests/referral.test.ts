// Tracciabilità del referral marketing: albero, uplink, KPI, audit trail,
// certificati verificabili e classificazione della rete (Hall of Fame).

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  buildReferralTree,
  computeReferralStats,
  findUpline,
  referralKpis,
  tierProgress,
  verifyCertificate,
} from '../src/lib/domain';
import {
  castVote,
  referralGraph,
  referralLeaderboard,
  registerWithReferral,
  usersById,
  verifyCertificateRecord,
} from '../src/lib/service';

describe('1) Albero di propagazione e catena di attribuzione', () => {
  it('u_votante: 3 invitati di 1° livello, di cui uno con propagazione di 2°', () => {
    const state = buildSeed();
    const tree = buildReferralTree('u_votante', state.referralEdges, usersById(state));
    assert.equal(tree.length, 3);
    const withChild = tree.find((n) => n.children.length > 0);
    assert.ok(withChild, 'almeno un invitato deve avere un 2° livello');
    assert.equal(withChild!.children[0].depth, 2);
    const pending = tree.filter((n) => n.status === 'pending');
    assert.equal(pending.length, 1, 'un invito ancora in attesa');
  });

  it('upline: chi ha invitato l’utente è tracciato con token e stato', () => {
    const state = buildSeed();
    const upline = findUpline('u_v_f1', state.referralEdges, usersById(state));
    assert.ok(upline);
    assert.equal(upline!.referrer?.id, 'u_votante');
    assert.equal(upline!.edge.status, 'validated');
    assert.ok(upline!.edge.token.length > 20);
    assert.ok(upline!.edge.validated_at);
  });

  it('chi entra spontaneamente non ha upline', () => {
    const state = buildSeed();
    assert.equal(findUpline('u_admin', state.referralEdges, usersById(state)), null);
  });

  it('KPI: inviti inviati, validati, pending e conversione', () => {
    const state = buildSeed();
    const kpis = referralKpis('u_votante', state.referralEdges);
    assert.equal(kpis.invitesSent, 3);
    assert.equal(kpis.invitesValidated, 2);
    assert.equal(kpis.invitesPending, 1);
    assert.ok(Math.abs(kpis.conversionRate - 2 / 3) < 0.001);
    assert.equal(kpis.depth2Validated, 1);
    assert.equal(kpis.impactWeight, 2.5); // 2 diretti (1 ciascuno) + 0.5 del 2° livello
  });

  it('progressi verso i 4 traguardi calcolati da statistiche reali', () => {
    const state = buildSeed();
    const byId = usersById(state);
    const stats = computeReferralStats('u_mecenate', state.referralEdges, byId);
    const progress = tierProgress(stats, true);
    assert.equal(progress.length, 4);
    assert.equal(progress[1].unlocked, true); // 5 amici → sconto 20%
    assert.equal(progress[2].unlocked, true); // 10 amici → pernottamento
    assert.equal(progress[3].unlocked, false); // serve 2° livello o VIP
  });
});

describe('2) Audit trail: validazione con sorgente e timestamp', () => {
  it('l’invito pending si valida al voto con sorgente "vote" e timestamp', () => {
    const state = buildSeed();
    const invited = state.users.find((u) => u.id === 'u_pend_1')!;
    const edge = state.referralEdges.find((e) => e.referred_id === invited.id)!;
    assert.equal(edge.status, 'pending');
    assert.equal(edge.validated_at, null);

    const res = castVote(state, invited, 'r_calcioni', invited.device_id);
    assert.equal(res.ok, true);
    assert.equal(res.referralValidated, true);
    assert.equal(edge.status, 'validated');
    assert.equal(edge.validation_source, 'vote');
    assert.ok(edge.validated_at, 'il timestamp di validazione deve essere registrato');
    assert.equal(edge.impact_weight, 1);
  });

  it('l’invito pending si valida pubblicando una variante con sorgente "ugc"', () => {
    const state = buildSeed();
    const friend = state.users.find((u) => u.id === 'u_pend_2')!;
    const edge = state.referralEdges.find((e) => e.referred_id === friend.id)!;
    // pubblica variante su una ricetta esistente
    const { createUgc } = require('../src/lib/service') as typeof import('../src/lib/service');
    createUgc(state, {
      baseRecipeId: 'r_calcioni',
      authorId: friend.id,
      title: 'Variante di prova',
      modifiedIngredients: [{ name: 'Pecorino', producer: 'Caseificio', certification: 'Locale', province: 'MC' }],
      modifiedTechniques: ['Cottura al forno'],
      tastingNotes: '',
      mediaUrls: [],
    });
    assert.equal(edge.status, 'validated');
    assert.equal(edge.validation_source, 'ugc');
  });

  it('ogni edge ha un referral token firmato e verificabile', () => {
    const state = buildSeed();
    for (const e of state.referralEdges) {
      assert.ok(e.token.includes('.'), 'formato token firmato');
      assert.ok(e.token.length > 30);
    }
  });

  it('un invito validato non viene ri-validato (idempotenza del peso)', () => {
    const state = buildSeed();
    const edge = state.referralEdges.find((e) => e.status === 'validated' && e.depth_level === 2)!;
    const before = { ...edge };
    const invited = state.users.find((u) => u.id === edge.referred_id)!;
    castVote(state, invited, 'r_frustingo', 'dev_idempotenza');
    assert.equal(edge.impact_weight, before.impact_weight);
    assert.equal(edge.validated_at, before.validated_at);
  });
});

describe('3) Hall of Fame e grafo aggregato', () => {
  it('classifica ordinata per impatto di rete', () => {
    const state = buildSeed();
    const board = referralLeaderboard(state);
    assert.ok(board.length >= 4);
    assert.equal(board[0].user_id, 'u_carismatico'); // 5 diretti + 3 depth2 + VIP
    assert.ok(board[0].impactScore > board[1].impactScore);
    const mecenate = board.find((r) => r.user_id === 'u_mecenate')!;
    assert.equal(mecenate.directValidated, 10);
    assert.equal(mecenate.impactScore, 100);
  });

  it('referralGraph espone upline, albero, KPI e audit degli edge', () => {
    const state = buildSeed();
    const graph = referralGraph(state, 'u_votante')!;
    assert.ok(graph);
    assert.equal(graph.tree.length, 3);
    assert.equal(graph.kpis.invitesSent, 3);
    assert.equal(graph.user.referral_code, 'VOTANT');
    assert.ok(graph.referralLink.includes('ref=VOTANT'));
    assert.ok(graph.inviteLink.includes('/invito/VOTANT'));
    assert.ok(graph.edges.every((e) => 'validation_source' in e && 'validated_at' in e));
  });
});

describe('4) Certificati digitali verificabili', () => {
  it('il certificato seed è valido e restituisce titolare e impatto', () => {
    const state = buildSeed();
    const badge = state.badges.find((b) => b.id === 'b_4')!;
    const res = verifyCertificateRecord(state, badge.verification_hash);
    assert.equal(res.valid, true);
    if (res.valid) {
      assert.equal(res.holder?.id, 'u_carismatico');
      assert.equal(res.badge.code, 'CARISMATICO_GUSTO');
      assert.ok(res.issuedCount >= 2);
    }
  });

  it('un certificato manomesso viene rifiutato', () => {
    const state = buildSeed();
    const badge = state.badges.find((b) => b.id === 'b_1')!;
    const tampered = badge.verification_hash.slice(0, -3) + 'AAA';
    const res = verifyCertificateRecord(state, tampered);
    assert.equal(res.valid, false);
    assert.equal(verifyCertificate(tampered), null);
  });

  it('un token valido ma di altro tipo (es. voucher) non è un certificato', () => {
    const state = buildSeed();
    const voucher = state.vouchers[0];
    const res = verifyCertificateRecord(state, voucher.qr_token);
    assert.equal(res.valid, false);
  });
});

describe('5) Coerenza con i premi', () => {
  it('voucher sconto emesso alla soglia dei 5 amici è spendibile nella struttura votata', () => {
    const state = buildSeed();
    const user = state.users.find((u) => u.id === 'u_votante')!;
    // primo voto su una ricetta non ancora votata: il voucher futuro sarà
    // legato alla struttura di quella ricetta
    const free = state.recipes.find(
      (r) => !state.votes.some((v) => v.user_id === user.id && v.recipe_id === r.id),
    )!;
    const expectedVenue = free.venue_id;
    castVote(state, user, free.id, 'dev_voto_venue');
    // 5 nuovi amici che si registrano col suo codice e votano
    for (let i = 0; i < 5; i++) {
      const reg = registerWithReferral(state, {
        name: `Nuovo Amico ${i}`,
        email: `nuovo.amico.${i}@test.it`,
        referralCode: user.referral_code,
        deviceId: `dev_nuovo_${i}`,
      });
      assert.equal(reg.ok, true);
      castVote(state, reg.user!, 'r_calcioni', `dev_nuovo_${i}`);
    }
    const voucher = state.vouchers.find((v) => v.user_id === user.id && v.reward_type === 'discount_20_percent');
    assert.ok(voucher, 'voucher sconto 20% emesso');
    assert.equal(voucher!.venue_id, expectedVenue);
  });
});
