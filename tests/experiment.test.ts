// MF-12: sperimentazione A/B delle campagne — assegnazione stabile, metriche per
// variante, premio di benvenuto differenziato, verdetto con confidenza statistica.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  normalCdf,
  pickVariant,
  relativeLift,
  stableBucket,
  twoProportionConfidence,
} from '../src/lib/experiment';
import {
  campaignExperimentResults,
  castVote,
  createCampaign,
  experimentVariantFor,
  listCampaigns,
  recordCampaignExperimentExposure,
  registerWithReferral,
  resolveBookingBenefit,
  startCampaignExperiment,
  updateCampaignExperiment,
} from '../src/lib/service';

const state = () => buildSeed();
const admin = (s: ReturnType<typeof state>) => s.users.find((u) => u.id === 'u_admin')!;
const owner = (s: ReturnType<typeof state>) => s.users.find((u) => u.id === 'u_ristoratore')!;
const hotel = (s: ReturnType<typeof state>) => s.users.find((u) => u.id === 'u_hotel')!;

/** Chiave device il cui hash finisce nella variante richiesta. */
function deviceFor(experimentId: string, split: number, variant: 'A' | 'B'): string {
  for (let i = 0; i < 500; i++) {
    const key = `dev_ab_${i}`;
    if (pickVariant(experimentId, key, split) === variant) return key;
  }
  throw new Error('nessuna chiave trovata per la variante');
}

describe('MF-12 — assegnazione stabile e statistica', () => {
  it('la stessa chiave ottiene sempre la stessa variante', () => {
    const buckets = new Set(Array.from({ length: 20 }, () => stableBucket('exp_test', 'dev_stabile')));
    assert.equal(buckets.size, 1);
    assert.equal(pickVariant('exp_test', 'dev_stabile', 50), pickVariant('exp_test', 'dev_stabile', 50));
  });

  it('lo split governa la quota di traffico su B', () => {
    const keys = Array.from({ length: 2000 }, (_, i) => `visit_${i}`);
    const share = (split: number) =>
      keys.filter((k) => pickVariant('exp_split', k, split) === 'B').length / keys.length;
    const low = share(10);
    const mid = share(50);
    const high = share(90);
    assert.ok(low > 0.05 && low < 0.16, `quota con split 10: ${low}`);
    assert.ok(mid > 0.44 && mid < 0.56, `quota con split 50: ${mid}`);
    assert.ok(high > 0.84 && high < 0.96, `quota con split 90: ${high}`);
  });

  it('la confidenza cresce con il divario e resta bassa a parità', () => {
    assert.equal(twoProportionConfidence(0, 0, 0, 0), 0);
    const pari = twoProportionConfidence(30, 100, 30, 100);
    assert.ok(pari < 60, `confidenza a parità: ${pari}`);
    const forte = twoProportionConfidence(20, 100, 45, 100);
    assert.ok(forte > 99, `confidenza con divario ampio: ${forte}`);
    assert.equal(Math.round(normalCdf(0) * 100) / 100, 0.5);
  });

  it('il lift relativo è nullo senza base e coerente con i valori', () => {
    assert.equal(relativeLift(0, 10), null);
    assert.equal(relativeLift(10, 15), 50);
    assert.equal(relativeLift(20, 10), -50);
  });
});

describe('MF-12 — esperimento sul seed', () => {
  it('il festival ha un esperimento in corso con due varianti e premi diversi', () => {
    const s = state();
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    assert.equal(festival.experiment?.status, 'running');
    assert.equal(festival.experiment?.split_b_pct, 50);
    assert.equal(festival.experiment?.variants.A.welcome_pct, 10);
    assert.equal(festival.experiment?.variants.B.welcome_pct, 15);
    const other = s.campaigns.find((c) => c.id === 'cmp_teatro')!;
    assert.equal(other.experiment, null);
  });

  it('le metriche separano le varianti e riportano esposizioni e campione', () => {
    const s = state();
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    const summary = campaignExperimentResults(s, festival)!;
    assert.equal(summary.variants.A.invites, 2);
    assert.equal(summary.variants.B.invites, 1);
    assert.equal(summary.variants.A.exposures, 8);
    assert.equal(summary.variants.B.exposures, 6);
    assert.equal(summary.exposures, 14);
    assert.equal(summary.samples_ready, false);
    assert.equal(summary.winner, null);
    assert.match(summary.recommendation, /Raccogli almeno 30 inviti/);
    // L'invito convertito in prenotazione è precedente all'esperimento: non conta in A o B.
    assert.equal(summary.variants.A.bookings + summary.variants.B.bookings, 0);
  });

  it('la campagna espone il quadro A/B anche nelle metriche di dashboard', () => {
    const s = state();
    const rows = listCampaigns(s);
    const festival = rows.find((c) => c.id === 'cmp_festival')!;
    assert.equal(festival.experiment?.status, 'running');
    const teatro = rows.find((c) => c.id === 'cmp_teatro')!;
    assert.equal(teatro.experiment, null);
  });
});

describe('MF-12 — avvio e gestione dell’esperimento', () => {
  it('solo chi gestisce la campagna può avviare l’esperimento', () => {
    const s = state();
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    // u_hotel non gestisce v_treia (owner: u_ristoratore)
    const denied = startCampaignExperiment(s, hotel(s), festival.id, { splitBPct: 50 });
    assert.equal(denied.ok, false);
    const deniedOwner = startCampaignExperiment(s, owner(s), festival.id, { splitBPct: 50 });
    assert.equal(deniedOwner.ok, false); // esperimento già in corso
    assert.equal(experimentVariantFor(festival, 'dev_x') !== null, true);
  });

  it('l’avvio valida split, campione, testi e premio', () => {
    const s = state();
    const adminUser = admin(s);
    const created = createCampaign(s, adminUser, {
      name: 'Campagna A/B',
      kind: 'festival',
      venueId: 'v_treia',
      budgetEur: 500,
      rewardCap: 50,
    });
    assert.equal(created.ok, true);
    const id = created.ok ? created.campaign.id : '';

    assert.equal(startCampaignExperiment(s, adminUser, id, { splitBPct: 96 }).ok, false);
    assert.equal(startCampaignExperiment(s, adminUser, id, { sampleGoal: 5 }).ok, false);
    assert.equal(startCampaignExperiment(s, adminUser, id, { headlineB: 'corta' }).ok, false);
    assert.equal(startCampaignExperiment(s, adminUser, id, { welcomePctB: 40 }).ok, false);
    assert.equal(startCampaignExperiment(s, adminUser, id, { primaryMetric: 'clic' as never }).ok, false);

    const ok = startCampaignExperiment(s, adminUser, id, {
      splitBPct: 40,
      sampleGoal: 20,
      primaryMetric: 'revenue',
      welcomePctB: 20,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.experiment.status, 'running');
      assert.equal(ok.experiment.split_b_pct, 40);
      assert.equal(ok.experiment.variants.B.welcome_pct, 20);
      assert.equal(ok.experiment.primary_metric, 'revenue');
    }
    assert.ok(s.marketingEvents.some((e) => e.type === 'experiment_started' && e.meta.campaign_id === id));
    // Doppio avvio bloccato
    assert.equal(startCampaignExperiment(s, adminUser, id, {}).ok, false);
  });

  it('pausa, split e conclusione con vincitore sono tracciati', () => {
    const s = state();
    const adminUser = admin(s);
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    const paused = updateCampaignExperiment(s, adminUser, festival.id, { status: 'paused' });
    assert.equal(paused.ok, true);
    assert.equal(festival.experiment?.status, 'paused');
    const exposureWhilePaused = recordCampaignExperimentExposure(s, festival, 'dev_pausa');
    assert.equal(exposureWhilePaused.ok, false);

    assert.equal(updateCampaignExperiment(s, adminUser, festival.id, { status: 'running' }).ok, true);
    assert.equal(updateCampaignExperiment(s, adminUser, festival.id, { splitBPct: 65 }).ok, true);
    assert.equal(festival.experiment?.split_b_pct, 65);
    assert.equal(updateCampaignExperiment(s, adminUser, festival.id, { splitBPct: 99 }).ok, false);

    const ended = updateCampaignExperiment(s, adminUser, festival.id, { status: 'ended', winner: 'B' });
    assert.equal(ended.ok, true);
    assert.equal(festival.experiment?.status, 'ended');
    assert.equal(festival.experiment?.winner, 'B');
    assert.ok(festival.experiment?.ended_at);
    assert.ok(
      s.marketingEvents.some((e) => e.type === 'experiment_concluded' && e.meta.campaign_id === festival.id),
    );
    // Un esperimento concluso non si riapre
    assert.equal(updateCampaignExperiment(s, adminUser, festival.id, { status: 'running' }).ok, false);
    assert.equal(experimentVariantFor(festival, 'dev_x'), null);
  });

  it('la conclusione automatica sceglie il leader solo con campione sufficiente', () => {
    const s = state();
    const adminUser = admin(s);
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    // Campione già pronto e varianti sbilanciate: A valida, B resta in attesa di voto.
    festival.experiment!.sample_goal = 1;
    const pendingB = s.referralEdges.find(
      (e) => e.campaign_id === 'cmp_festival' && e.experiment_variant === 'B',
    )!;
    pendingB.status = 'pending';
    const res = updateCampaignExperiment(s, adminUser, festival.id, { status: 'ended' });
    assert.equal(res.ok, true);
    assert.equal(festival.experiment!.winner, 'A');
  });
});

describe('MF-12 — esposizione e premio per variante', () => {
  it('l’esposizione è registrata una volta sola per visitatore', () => {
    const s = state();
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    const before = s.marketingEvents.filter((e) => e.type === 'experiment_exposed').length;
    const first = recordCampaignExperimentExposure(s, festival, 'dev_nuovo');
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.repeated, false);
      const again = recordCampaignExperimentExposure(s, festival, 'dev_nuovo');
      assert.equal(again.ok && again.repeated, true);
      if (again.ok) assert.equal(again.variant, first.variant);
      // Il device in minuscolo/maiuscolo non cambia la variante.
      const upper = recordCampaignExperimentExposure(s, festival, 'DEV_NUOVO');
      assert.equal(upper.ok && upper.variant, first.variant);
    }
    const after = s.marketingEvents.filter((e) => e.type === 'experiment_exposed').length;
    assert.equal(after, before + 1);
    const event = s.marketingEvents.filter((e) => e.type === 'experiment_exposed').at(-1)!;
    assert.equal(typeof event.meta.visitor, 'string');
    assert.equal(JSON.stringify(event.meta).includes('dev_nuovo'), false);
  });

  it('iscrizione e landing concordano sulla variante per lo stesso device', () => {
    const s = state();
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    const device = deviceFor(festival.experiment!.id, festival.experiment!.split_b_pct, 'B');
    const landing = recordCampaignExperimentExposure(s, festival, device);
    const reg = registerWithReferral(s, {
      name: 'Invitato B',
      email: `b_${Date.now()}@example.it`,
      referralCode: 'FESTA1',
      deviceId: device,
    });
    assert.equal(reg.ok, true);
    assert.equal(landing.ok && landing.variant, 'B');
    assert.equal(reg.edge?.experiment_variant, 'B');
  });

  it('il premio di benvenuto segue il valore della variante, fino allo sconto', () => {
    const s = state();
    const adminUser = admin(s);
    const created = createCampaign(s, adminUser, {
      name: 'Campagna premio variante',
      kind: 'festival',
      venueId: 'v_bellini',
      budgetEur: 400,
      rewardCap: 30,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const campaign = created.campaign;
    const started = startCampaignExperiment(s, adminUser, campaign.id, {
      splitBPct: 50,
      sampleGoal: 10,
      welcomePctA: 10,
      welcomePctB: 25,
    });
    assert.equal(started.ok, true);

    const device = deviceFor(started.ok ? started.experiment.id : campaign.experiment!.id, 50, 'B');
    const reg = registerWithReferral(s, {
      name: 'Cliente B',
      email: `cliente_b_${Date.now()}@example.it`,
      referralCode: campaign.code,
      deviceId: device,
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.edge?.experiment_variant, 'B');

    castVote(s, reg.user!, 'r_calcioni', device);
    const voucher = s.vouchers.find(
      (v) => v.user_id === reg.user!.id && v.reward_type === 'welcome_10_percent',
    );
    assert.ok(voucher, 'premio di benvenuto emesso');
    assert.equal(voucher!.value_pct, 25);
    assert.equal(voucher!.experiment_variant, 'B');
    assert.equal(voucher!.campaign_id, campaign.id);

    // Lo sconto applicato alla prenotazione usa il valore della variante.
    const benefit = resolveBookingBenefit(s, reg.user!, s.experiences.find((e) => e.id === 'exp_1')!, 1);
    assert.equal(benefit.voucher?.id, voucher!.id);
    assert.equal(benefit.discount, Math.round(45 * 0.25 * 100) / 100);
    assert.match(benefit.reason, /premio di benvenuto 25%/);
  });

  it('le metriche contano l’invito nella variante giusta', () => {
    const s = state();
    const festival = s.campaigns.find((c) => c.id === 'cmp_festival')!;
    const device = deviceFor(festival.experiment!.id, festival.experiment!.split_b_pct, 'A');
    const reg = registerWithReferral(s, {
      name: 'Invitato A',
      email: `a_${Date.now()}@example.it`,
      referralCode: 'FESTA1',
      deviceId: device,
    });
    assert.equal(reg.edge?.experiment_variant, 'A');
    const summary = campaignExperimentResults(s, festival)!;
    assert.equal(summary.variants.A.invites, 3);
    assert.equal(summary.variants.B.invites, 1);
  });
});
