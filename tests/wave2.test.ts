// Wave 2 del piano marketing: MF-07 campagne con codice dedicato, budget sconti
// e cap premi, confronto campagne nella dashboard.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  CAMPAIGN_KIND_LABELS,
  campaignAcceptsInvites,
  campaignMetrics,
  castVote,
  claimReferral,
  createCampaign,
  listCampaigns,
  marketingMetrics,
  registerWithReferral,
  resolveBookingBenefit,
  resolveCode,
  resolveReferralCode,
  staffAttribution,
  updateCampaign,
} from '../src/lib/service';
import { dailyPin } from '../src/lib/domain';

const state = () => buildSeed();
const admin = (s: ReturnType<typeof state>) => s.users.find((u) => u.id === 'u_admin')!;
const owner = (s: ReturnType<typeof state>) => s.users.find((u) => u.id === 'u_ristoratore')!;

describe('MF-07 — codici dedicati di campagna', () => {
  it('il seed copre le 5 tipologie con codice, budget e cap', () => {
    const s = state();
    assert.equal(s.campaigns.length, 5);
    const kinds = s.campaigns.map((c) => c.kind).sort();
    assert.deepEqual(kinds, ['ancillary_event', 'festival', 'hotel_partner', 'show', 'winery']);
    for (const c of s.campaigns) {
      assert.match(c.code, /^[0-9A-HJKMNP-TV-Z]{4,12}$/);
      assert.ok(c.budget_eur > 0);
      assert.ok(c.reward_cap > 0);
      assert.ok(CAMPAIGN_KIND_LABELS[c.kind]);
    }
  });

  it('il codice campagna risolve referrer e campagna, ignorando maiuscole', () => {
    const s = state();
    const lower = resolveCode(s, 'festa1');
    assert.equal(lower.campaign?.id, 'cmp_festival');
    assert.equal(lower.referrer?.id, 'u_chef');

    const personal = resolveCode(s, 'VOTANT');
    assert.equal(personal.campaign, null);
    assert.equal(personal.referrer?.id, 'u_votante');

    const unknown = resolveCode(s, 'ZZZZZZZZ');
    assert.equal(unknown.referrer, null);
    assert.equal(unknown.campaign, null);
  });

  it('la verifica pubblica espone la campagna senza dati personali', () => {
    const s = state();
    const res = resolveReferralCode(s, 'CANT1N');
    assert.equal(res.valid, true);
    assert.equal(res.valid === true ? res.kind : '', 'campaign');
    assert.equal(res.valid === true ? res.campaign?.name : '', 'Esperienza cantine: Verdicchio in cantina');
    assert.equal(res.valid === true ? res.campaign?.kindLabel : '', 'Esperienza cantine');
  });

  it('iscrizione con codice campagna: edge taggato e struttura valorizzata', () => {
    const s = state();
    const reg = registerWithReferral(s, {
      name: 'Amica del Festival',
      email: 'festa@test.it',
      referralCode: 'festa1',
      deviceId: 'dev-festa',
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.campaign?.id, 'cmp_festival');
    assert.equal(reg.edge?.campaign_id, 'cmp_festival');
    assert.equal(reg.edge?.referrer_id, 'u_chef');
    assert.equal(reg.edge?.attributed_venue_id, 'v_treia');
  });

  it('campagna conclusa e claim con codice campagna restano tracciati', () => {
    const s = state();
    s.campaigns.find((c) => c.id === 'cmp_ancillare')!.ends_at = '2025-12-01T00:00:00.000Z';
    assert.equal(campaignAcceptsInvites(s.campaigns.find((c) => c.id === 'cmp_ancillare')!), false);

    const reg = registerWithReferral(s, { name: 'Claim Festival', email: 'claim-f@test.it', deviceId: 'dev-cf2' });
    const res = claimReferral(s, reg.user!, 'A1BERG');
    assert.equal(res.ok, true);
    assert.equal(res.edge?.campaign_id, 'cmp_hotel');
    assert.equal(res.edge?.attributed_venue_id, 'v_offida');
  });

  it('l’attribuzione staff accetta anche un codice campagna', () => {
    const s = state();
    const reg = registerWithReferral(s, { name: 'Cliente Festival', email: 'staff-f@test.it', deviceId: 'dev-sf' });
    const res = staffAttribution(s, 'u_ristoratore', 'v_bellini', 'TEATR0', reg.user!.email, dailyPin('v_bellini'));
    assert.equal(res.ok, true);
    assert.equal(res.ok === true ? res.edge.campaign_id : '', 'cmp_teatro');
  });
});

describe('MF-07 — premi finanziati dalle campagne', () => {
  const newCampaign = (s: ReturnType<typeof state>, budget: number, cap: number, code?: string) => {
    const res = createCampaign(s, admin(s), {
      name: `Campagna test ${code ?? budget}`,
      kind: 'festival',
      code,
      venueId: 'v_bellini',
      budgetEur: budget,
      rewardCap: cap,
    });
    assert.equal(res.ok, true);
    return res.ok === true ? res.campaign : null;
  };

  it('il premio di benvenuto è attribuito alla campagna e alla sua struttura', () => {
    const s = state();
    const reg = registerWithReferral(s, {
      name: 'Premio Campagna',
      email: 'premio-cmp@test.it',
      referralCode: 'FESTA1',
      deviceId: 'dev-pc',
    });
    castVote(s, reg.user!, 'r_calcioni', 'dev-pc');
    const welcome = s.vouchers.find((v) => v.user_id === reg.user!.id && v.reward_type === 'welcome_10_percent');
    assert.ok(welcome);
    assert.equal(welcome!.campaign_id, 'cmp_festival');
    assert.equal(welcome!.venue_id, 'v_treia');
  });

  it('il cap premi blocca l’emissione oltre la soglia', () => {
    const s = state();
    const campaign = newCampaign(s, 500, 1, 'CAP1')!;
    const first = registerWithReferral(s, { name: 'Uno', email: 'cap1@test.it', referralCode: campaign.code, deviceId: 'dev-cap1' });
    castVote(s, first.user!, 'r_calcioni', 'dev-cap1');
    const second = registerWithReferral(s, { name: 'Due', email: 'cap2@test.it', referralCode: campaign.code, deviceId: 'dev-cap2' });
    castVote(s, second.user!, 'r_calcioni', 'dev-cap2');
    const issued = s.vouchers.filter((v) => v.campaign_id === campaign.id);
    assert.equal(issued.length, 1);
    assert.ok(s.marketingEvents.some((e) => e.type === 'campaign_cap_reached'));
  });

  it('il budget esaurito non applica lo sconto in prenotazione', () => {
    const s = state();
    const campaign = newCampaign(s, 5, 10, 'BUDGET')!;
    const reg = registerWithReferral(s, { name: 'Budget', email: 'budget@test.it', referralCode: campaign.code, deviceId: 'dev-bg' });
    castVote(s, reg.user!, 'r_calcioni', 'dev-bg');
    const welcome = s.vouchers.find((v) => v.user_id === reg.user!.id && v.campaign_id === campaign.id);
    assert.ok(welcome, 'il premio esiste ma il budget è minimo');

    // exp_1 è della struttura della campagna (v_bellini) e costa 45 €: 10% = 4,5 €
    const exp = s.experiences.find((e) => e.id === 'exp_1')!;
    campaign.budget_eur = 4; // budget inferiore allo sconto maturato
    const benefit = resolveBookingBenefit(s, reg.user!, exp, 1);
    assert.equal(benefit.discount, 0);
    assert.match(benefit.reason, /budget campagna/);
  });

  it('campagna in pausa: nessun premio, evento tracciato', () => {
    const s = state();
    const campaign = newCampaign(s, 500, 20, 'PAUSA')!;
    const pause = updateCampaign(s, admin(s), campaign.id, { status: 'paused' });
    assert.equal(pause.ok, true);
    const reg = registerWithReferral(s, { name: 'Pausa', email: 'pausa@test.it', referralCode: campaign.code, deviceId: 'dev-pausa' });
    assert.equal(reg.edge?.campaign_id, campaign.id);
    castVote(s, reg.user!, 'r_calcioni', 'dev-pausa');
    assert.equal(s.vouchers.filter((v) => v.user_id === reg.user!.id && v.campaign_id === campaign.id).length, 0);
    assert.ok(s.marketingEvents.some((e) => e.type === 'campaign_budget_exhausted' && e.meta.campaign_id === campaign.id));
  });
});

describe('MF-07 — gestione campagne', () => {
  it('valida budget, cap, tipologia e unicità del codice', () => {
    const s = state();
    const base = { name: 'Campagna X', kind: 'show' as const, budgetEur: 100, rewardCap: 5, venueId: 'v_bellini' };
    assert.equal(createCampaign(s, admin(s), { ...base, budgetEur: 0 }).ok, false);
    assert.equal(createCampaign(s, admin(s), { ...base, rewardCap: 0 }).ok, false);
    assert.equal(createCampaign(s, admin(s), { ...base, kind: 'altro' as never }).ok, false);
    const dupUser = createCampaign(s, admin(s), { ...base, code: 'votant' });
    assert.equal(dupUser.ok, false);
    assert.match(dupUser.ok === false ? dupUser.reason : '', /già in uso/);
    const dupCampaign = createCampaign(s, admin(s), { ...base, code: 'FESTA1' });
    assert.equal(dupCampaign.ok, false);
  });

  it('solo la struttura proprietaria crea campagne sui propri locali', () => {
    const s = state();
    const other = s.users.find((u) => u.id === 'u_hotel')!;
    const res = createCampaign(s, other, { name: 'Non mia', kind: 'show', budgetEur: 100, rewardCap: 5, venueId: 'v_bellini' });
    assert.equal(res.ok, false);
    assert.match(res.ok === false ? res.reason : '', /riservate/);
    const ok = createCampaign(s, owner(s), { name: 'Mia', kind: 'show', budgetEur: 100, rewardCap: 5, venueId: 'v_bellini' });
    assert.equal(ok.ok, true);
    assert.match(ok.ok === true ? ok.campaign.code : '', /^[0-9A-HJKMNP-TV-Z]{8}$/);
  });

  it('pausa e ripresa sono riservate a struttura e amministrazione', () => {
    const s = state();
    assert.equal(updateCampaign(s, s.users.find((u) => u.id === 'u_hotel')!, 'cmp_teatro', { status: 'paused' }).ok, false);
    assert.equal(updateCampaign(s, owner(s), 'cmp_teatro', { status: 'paused' }).ok, true);
    assert.equal(s.campaigns.find((c) => c.id === 'cmp_teatro')!.status, 'paused');
    assert.equal(updateCampaign(s, admin(s), 'cmp_teatro', { budgetEur: 50 }).ok, true);
    assert.equal(s.campaigns.find((c) => c.id === 'cmp_teatro')!.budget_eur, 50);
  });
});

describe('MF-07 — dashboard: confronto campagne', () => {
  it('le metriche per campagna aggregano inviti, prenotazioni, premi e budget', () => {
    const s = state();
    const metrics = marketingMetrics(s);
    assert.ok(metrics.campaigns.length >= 5);
    const festival = metrics.campaigns.find((c) => c.id === 'cmp_festival')!;
    assert.ok(festival.invites >= 4, `inviti festival: ${festival.invites}`);
    assert.ok(festival.validated >= 4);
    assert.equal(festival.bookings, 1);
    assert.equal(festival.revenue, 95);
    assert.equal(festival.budgetUsed, 19);
    assert.equal(festival.budgetLeft, festival.budgetEur - 19);
    assert.equal(festival.conversionRate, Math.round((1 / festival.validated) * 1000) / 10);
  });

  it('i totali campagna sono coerenti con le righe e non contengono dati personali', () => {
    const s = state();
    const metrics = marketingMetrics(s);
    const sumInvites = metrics.campaigns.reduce((a, c) => a + c.invites, 0);
    assert.equal(metrics.campaignTotals.invites, sumInvites);
    const dump = JSON.stringify(metrics.campaigns);
    assert.equal(dump.includes('@example.it'), false);
  });

  it('campaignMetrics riporta lo stato effettivo (attiva, conclusa, esaurita)', () => {
    const s = state();
    const show = s.campaigns.find((c) => c.id === 'cmp_teatro')!;
    assert.equal(campaignMetrics(s, show).state, 'active');
    show.ends_at = '2025-01-01T00:00:00.000Z';
    assert.equal(campaignMetrics(s, show).state, 'ended');
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    festival.budget_eur = 19; // pari al budget già consumato (sconto seed)
    assert.equal(campaignMetrics(s, festival).state, 'exhausted');
  });

  it('filtro per struttura e per referrer', () => {
    const s = state();
    assert.equal(listCampaigns(s, { venueId: 'v_offida' }).length, 1);
    assert.ok(listCampaigns(s, { ownerId: 'u_chef' }).some((c) => c.id === 'cmp_festival'));
    assert.equal(listCampaigns(s, { ownerId: 'u_hotel' }).some((c) => c.id === 'cmp_festival'), false);
  });
});
