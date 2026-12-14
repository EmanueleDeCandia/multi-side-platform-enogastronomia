// ── Servizi applicativi: operazioni usate dalle API route ────────────────────

import type {
  Badge,
  Campaign,
  CampaignExperiment,
  CampaignExperimentMetric,
  CampaignKind,
  ExperimentVariant,
  DbState,
  Recipe,
  ReferralEdge,
  RewardVoucher,
  AccreditationType,
  EventAccreditation,
  AttributionMethod,
  ExperienceBooking,
  MarketingEvent,
  Notification,
  NotificationCategory,
  NotificationKind,
  NotificationSettings,
  PaymentMethod,
  Tier,
  TourismExperience,
  User,
  VariationChallenge,
} from './types';
import {
  addDays,
  averageTechnicalScore,
  buildReferralTree,
  canRefer,
  CLAIM_WINDOW_DAYS,
  canVote,
  compositeScore,
  computeReferralStats,
  dailyPin,
  deviceAccountCount,
  evaluateTier,
  findUpline,
  kFactor,
  MAX_ACCOUNTS_PER_DEVICE,
  maskName,
  newCampaignCode,
  newId,
  newReferralCode,
  normalizeReferralCode,
  referralKpis,
  verifyCertificate,
  signToken,
  TIER_BADGE_CODES,
  TIER_LABELS,
  TIER_ORDER,
  tierProgress,
  verifyToken,
  VOUCHER_TTL_DAYS,
  vouchersForTier,
  weightedTechnicalScore,
  xpForAction,
} from './domain';
import {
  experimentIsLive,
  fnv1a32,
  pickVariant,
  relativeLift,
  stableBucket,
  twoProportionConfidence,
} from './experiment';
import { db, persistSoon } from './store';
import {
  accountContext,
  canManageVenue,
  canOperateVenue,
  isAdmin,
  maskEmail,
  publicUser,
  type AccountContext,
  type PublicUser,
} from './authz';

export type { CampaignExperimentMetric };

export function usersById(state: DbState): Map<string, User> {
  return new Map(state.users.map((u) => [u.id, u]));
}

export function getUser(state: DbState, id: string | null): User | null {
  if (!id) return null;
  return state.users.find((u) => u.id === id) ?? null;
}

export function referralCodeOf(state: DbState, userId: string): string | null {
  return state.users.find((u) => u.id === userId)?.referral_code ?? null;
}

/** Trova il referrer a partire da un codice digitato, normalizzando (MF-01). */
export function findReferrerByCode(state: DbState, rawCode: string | null | undefined): User | null {
  const code = normalizeReferralCode(rawCode);
  if (!code) return null;
  return (
    state.users.find((u) => normalizeReferralCode(u.referral_code) === code) ?? null
  );
}

// ── MF-07: campagne con codice dedicato, budget e cap premi ──────────────────

export const CAMPAIGN_KIND_LABELS: Record<CampaignKind, string> = {
  show: 'Spettacolo',
  festival: 'Festival',
  ancillary_event: 'Evento ancillare',
  winery: 'Esperienza cantine',
  hotel_partner: 'Esperienza hotel partner',
};

export function findCampaignByCode(state: DbState, rawCode: string | null | undefined): Campaign | null {
  const code = normalizeReferralCode(rawCode);
  if (!code || code.length < 4) return null;
  return state.campaigns.find((c) => normalizeReferralCode(c.code) === code) ?? null;
}

/**
 * Risolve un codice digitato: prima le campagne (codici dedicati), poi i codici
 * invito personali. Un codice campagna attribuisce al referrer della campagna.
 */
export function resolveCode(
  state: DbState,
  rawCode: string | null | undefined,
): { referrer: User | null; campaign: Campaign | null } {
  const campaign = findCampaignByCode(state, rawCode);
  if (campaign) {
    const referrer = state.users.find((u) => u.id === campaign.referrer_user_id) ?? null;
    return { referrer, campaign };
  }
  return { referrer: findReferrerByCode(state, rawCode), campaign: null };
}

/** La campagna accetta nuovi inviti solo se attiva e dentro la finestra. */
export function campaignAcceptsInvites(campaign: Campaign, at: Date = new Date()): boolean {
  if (campaign.status !== 'active') return false;
  const iso = at.toISOString();
  return campaign.starts_at <= iso && iso <= campaign.ends_at;
}

/** Premio spendibile: la campagna ha ancora cap e budget disponibili. */
export function campaignRewardRoom(state: DbState, campaignId: string | null) {
  if (!campaignId) return { room: true as const, capLeft: Infinity, budgetLeft: Infinity };
  const campaign = state.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return { room: false as const, reason: 'campagna non trovata', capLeft: 0, budgetLeft: 0 };
  const issued = state.vouchers.filter((v) => v.campaign_id === campaign.id).length;
  const spent = campaignBudgetUsed(state, campaign.id);
  const capLeft = Math.max(0, campaign.reward_cap - issued);
  const budgetLeft = Math.round((campaign.budget_eur - spent) * 100) / 100;
  return { room: capLeft > 0 && budgetLeft > 0, campaign, capLeft, budgetLeft };
}

/** Budget consumato: sconti applicati dalle prenotazioni attribuite alla campagna. */
export function campaignBudgetUsed(state: DbState, campaignId: string): number {
  const edgeIds = new Set(
    state.referralEdges.filter((e) => e.campaign_id === campaignId).map((e) => e.id),
  );
  const bookingIds = new Set(
    state.experienceBookings
      .filter((b) => b.status === 'booked' && b.referral_edge_id && edgeIds.has(b.referral_edge_id))
      .map((b) => b.id),
  );
  const spent = state.accreditations
    .filter((a) => bookingIds.has(a.booking_id))
    .reduce((sum, a) => sum + a.discount_eur, 0);
  return Math.round(spent * 100) / 100;
}

export interface CampaignMetrics {
  id: string;
  code: string;
  name: string;
  kind: CampaignKind;
  kind_label: string;
  status: Campaign['status'];
  state: 'active' | 'paused' | 'ended' | 'exhausted';
  venue_id: string | null;
  referrer: { id: string; name: string } | null;
  starts_at: string;
  ends_at: string;
  invites: number;
  validated: number;
  bookings: number;
  revenue: number;
  conversionRate: number;
  rewardIssued: number;
  rewardCap: number;
  budgetEur: number;
  budgetUsed: number;
  budgetLeft: number;
  /** MF-12: quadro dell'esperimento A/B, null se la campagna non ne ha uno. */
  experiment: CampaignExperimentSummary | null;
}

export function campaignMetrics(state: DbState, campaign: Campaign): CampaignMetrics {
  const edges = state.referralEdges.filter((e) => e.campaign_id === campaign.id);
  const edgeIds = new Set(edges.map((e) => e.id));
  const bookings = state.experienceBookings.filter(
    (b) => b.status === 'booked' && b.referral_edge_id && edgeIds.has(b.referral_edge_id),
  );
  const revenue = Math.round(bookings.reduce((a, b) => a + b.amount_eur, 0) * 100) / 100;
  const validated = edges.filter((e) => e.status === 'validated').length;
  const rewardIssued = state.vouchers.filter((v) => v.campaign_id === campaign.id).length;
  const budgetUsed = campaignBudgetUsed(state, campaign.id);
  const budgetLeft = Math.round((campaign.budget_eur - budgetUsed) * 100) / 100;
  const now = new Date().toISOString();
  const stateLabel: CampaignMetrics['state'] =
    campaign.status === 'paused' ? 'paused' : campaign.ends_at < now ? 'ended' : rewardIssued >= campaign.reward_cap || budgetLeft <= 0 ? 'exhausted' : 'active';
  return {
    id: campaign.id,
    code: campaign.code,
    name: campaign.name,
    kind: campaign.kind,
    kind_label: CAMPAIGN_KIND_LABELS[campaign.kind],
    status: campaign.status,
    state: stateLabel,
    venue_id: campaign.venue_id,
    referrer: (() => {
      const u = state.users.find((x) => x.id === campaign.referrer_user_id);
      return u ? { id: u.id, name: maskName(u.name) } : null;
    })(),
    starts_at: campaign.starts_at,
    ends_at: campaign.ends_at,
    invites: edges.length,
    validated,
    bookings: bookings.length,
    revenue,
    conversionRate: validated > 0 ? Math.round((bookings.length / validated) * 1000) / 10 : 0,
    rewardIssued,
    rewardCap: campaign.reward_cap,
    budgetEur: campaign.budget_eur,
    budgetUsed,
    budgetLeft,
    experiment: campaignExperimentResults(state, campaign),
  };
}


export function listCampaigns(state: DbState, filter?: { venueId?: string | null; ownerId?: string | null }): CampaignMetrics[] {
  return state.campaigns
    .filter((c) => {
      if (filter?.venueId && c.venue_id !== filter.venueId) return false;
      if (filter?.ownerId) {
        const venue = state.venues.find((v) => v.id === c.venue_id);
        const mine = c.referrer_user_id === filter.ownerId || venue?.owner_user_id === filter.ownerId;
        if (!mine) return false;
      }
      return true;
    })
    .map((c) => campaignMetrics(state, c))
    .sort((a, b) => b.revenue - a.revenue || b.invites - a.invites);
}

export interface CampaignInput {
  name: string;
  kind: CampaignKind;
  code?: string;
  venueId?: string | null;
  referrerUserId?: string | null;
  startsAt?: string;
  endsAt?: string;
  budgetEur: number;
  rewardCap: number;
}

/** Creazione campagna: codice dedicato unico, budget e cap obbligatori. */
export function createCampaign(
  state: DbState,
  actor: User,
  input: CampaignInput,
): { ok: true; campaign: Campaign } | { ok: false; reason: string } {
  const name = input.name.trim();
  if (name.length < 3) return { ok: false, reason: 'nome campagna troppo corto' };
  if (!CAMPAIGN_KIND_LABELS[input.kind]) return { ok: false, reason: 'tipologia campagna non valida' };
  if (!(input.budgetEur > 0)) return { ok: false, reason: 'budget campagna obbligatorio e maggiore di zero' };
  if (!(input.rewardCap > 0)) return { ok: false, reason: 'cap premi obbligatorio e maggiore di zero' };
  const venue = input.venueId ? state.venues.find((v) => v.id === input.venueId) ?? null : null;
  if (input.venueId && !venue) return { ok: false, reason: 'struttura non trovata' };
  if (actor.role !== 'admin' && (!venue || venue.owner_user_id !== actor.id)) {
    return { ok: false, reason: 'campagne riservate alla struttura o all’organizzazione' };
  }
  const referrerId = input.referrerUserId ?? actor.id;
  const referrer = state.users.find((u) => u.id === referrerId);
  if (!referrer) return { ok: false, reason: 'referrer della campagna non trovato' };
  if (input.referrerUserId && actor.role !== 'admin' && referrerId !== actor.id) {
    return { ok: false, reason: 'puoi attribuire la campagna solo a te stesso' };
  }
  const taken = [...state.users.map((u) => u.referral_code), ...state.campaigns.map((c) => c.code)];
  const code = normalizeReferralCode(input.code) || newCampaignCode(taken);
  if (code.length < 4) return { ok: false, reason: 'codice campagna troppo corto' };
  if (taken.some((c) => normalizeReferralCode(c) === code)) {
    return { ok: false, reason: 'codice già in uso (invito o campagna)' };
  }
  const now = new Date();
  const startsAt = input.startsAt ?? now.toISOString();
  const endsAt = input.endsAt ?? addDays(now, 90);
  if (startsAt >= endsAt) return { ok: false, reason: 'la fine campagna deve seguire l’inizio' };
  const campaign: Campaign = {
    id: newId('cmp'),
    code,
    name,
    kind: input.kind,
    referrer_user_id: referrer.id,
    venue_id: venue?.id ?? null,
    starts_at: startsAt,
    ends_at: endsAt,
    budget_eur: Math.round(input.budgetEur * 100) / 100,
    reward_cap: Math.round(input.rewardCap),
    status: 'active',
    created_at: now.toISOString(),
    experiment: null,
  };
  state.campaigns.push(campaign);
  logEvent(state, 'campaign_created', {
    userId: actor.id,
    code: campaign.code,
    meta: { campaign_id: campaign.id, kind: campaign.kind, budget_eur: campaign.budget_eur, reward_cap: campaign.reward_cap },
  });
  persistSoon(state);
  return { ok: true, campaign };
}

export function updateCampaign(
  state: DbState,
  actor: User,
  campaignId: string,
  patch: { status?: 'active' | 'paused'; budgetEur?: number; rewardCap?: number; endsAt?: string },
): { ok: true; campaign: Campaign } | { ok: false; reason: string } {
  const campaign = state.campaigns.find((c) => c.id === campaignId || normalizeReferralCode(c.code) === normalizeReferralCode(campaignId));
  if (!campaign) return { ok: false, reason: 'campagna non trovata' };
  const venue = campaign.venue_id ? state.venues.find((v) => v.id === campaign.venue_id) : null;
  const allowed = actor.role === 'admin' || campaign.referrer_user_id === actor.id || venue?.owner_user_id === actor.id;
  if (!allowed) return { ok: false, reason: 'campagna riservata alla struttura o all’organizzazione' };
  if (patch.status && !['active', 'paused'].includes(patch.status)) return { ok: false, reason: 'stato campagna non valido' };
  if (patch.budgetEur !== undefined && !(patch.budgetEur > 0)) return { ok: false, reason: 'budget non valido' };
  if (patch.rewardCap !== undefined && !(patch.rewardCap > 0)) return { ok: false, reason: 'cap premi non valido' };
  if (patch.status) campaign.status = patch.status;
  if (patch.budgetEur !== undefined) campaign.budget_eur = Math.round(patch.budgetEur * 100) / 100;
  if (patch.rewardCap !== undefined) campaign.reward_cap = Math.round(patch.rewardCap);
  if (patch.endsAt) {
    if (patch.endsAt <= campaign.starts_at) return { ok: false, reason: 'la fine campagna deve seguire l’inizio' };
    campaign.ends_at = patch.endsAt;
  }
  logEvent(state, 'campaign_updated', {
    userId: actor.id,
    code: campaign.code,
    meta: { campaign_id: campaign.id, status: campaign.status, budget_eur: campaign.budget_eur, reward_cap: campaign.reward_cap },
  });
  persistSoon(state);
  return { ok: true, campaign };
}


// ── MF-12: sperimentazione A/B delle campagne ────────────────────────────────

export const EXPERIMENT_METRIC_LABELS: Record<CampaignExperimentMetric, string> = {
  conversion_rate: 'Tasso di validazione degli inviti',
  revenue: 'Fatturato per invito',
  reward_redemption: 'Riscatto dei premi',
};

export const EXPERIMENT_DEFAULT_HEADLINES: Record<ExperimentVariant, string> = {
  A: 'Entra nel concorso, vota le ricette delle Marche e sblocca il premio di benvenuto.',
  B: 'Il tuo invito vale subito: vota una ricetta e ricevi il premio di benvenuto maggiorato.',
};

export interface CampaignExperimentInput {
  splitBPct?: number;
  primaryMetric?: CampaignExperimentMetric;
  sampleGoal?: number;
  headlineA?: string;
  headlineB?: string;
  labelA?: string;
  labelB?: string;
  welcomePctA?: number;
  welcomePctB?: number;
}

export interface CampaignExperimentPatch {
  status?: 'running' | 'paused' | 'ended';
  splitBPct?: number;
  sampleGoal?: number;
  winner?: ExperimentVariant | null;
  headlineA?: string;
  headlineB?: string;
  labelB?: string;
  welcomePctB?: number;
}

export interface CampaignExperimentVariantResult {
  variant: ExperimentVariant;
  label: string;
  headline: string;
  welcome_pct: number;
  exposures: number;
  invites: number;
  validated: number;
  bookings: number;
  revenue: number;
  rewards_issued: number;
  rewards_redeemed: number;
  /** Numeratore e denominatore della metrica primaria (per il test statistico). */
  converted: number;
  total: number;
  rate_pct: number;
  revenue_per_invite: number;
}

export interface CampaignExperimentSummary {
  id: string;
  campaign_id: string;
  campaign_code: string;
  status: CampaignExperiment['status'];
  split_b_pct: number;
  primary_metric: CampaignExperimentMetric;
  primary_metric_label: string;
  sample_goal: number;
  started_at: string;
  updated_at: string;
  ended_at: string | null;
  winner: ExperimentVariant | null;
  variants: { A: CampaignExperimentVariantResult; B: CampaignExperimentVariantResult };
  exposures: number;
  leader: ExperimentVariant | null;
  lift_pct: number | null;
  confidence: number;
  samples_ready: boolean;
  recommendation: string;
}

export function findCampaign(state: DbState, idOrCode: string): Campaign | null {
  const key = normalizeReferralCode(idOrCode);
  return (
    state.campaigns.find(
      (c) => c.id === idOrCode || (key.length >= 4 && normalizeReferralCode(c.code) === key),
    ) ?? null
  );
}

/** Permesso di gestione campagna: organizzazione, referrer o struttura titolare. */
export function canManageCampaign(state: DbState, actor: User, campaign: Campaign): boolean {
  if (isAdmin(actor)) return true;
  if (campaign.referrer_user_id === actor.id) return true;
  return campaign.venue_id ? canManageVenue(state, actor, campaign.venue_id) : false;
}

/** Variante stabile per una chiave visitatore, solo con esperimento in corso. */
export function experimentVariantFor(campaign: Campaign | null | undefined, key: string): ExperimentVariant | null {
  if (!campaign?.experiment || !experimentIsLive(campaign.experiment)) return null;
  return pickVariant(campaign.experiment.id, key, campaign.experiment.split_b_pct);
}

/**
 * Esposizione dell'invitato alla landing di campagna: assegna la variante e
 * registra l'evento una sola volta per visitatore (chiave hashata, nessun dato
 * personale negli eventi).
 */
export function recordCampaignExperimentExposure(
  state: DbState,
  campaign: Campaign,
  visitorKey: string,
): {
  ok: true;
  experiment_id: string;
  variant: ExperimentVariant;
  label: string;
  headline: string;
  welcome_pct: number;
  split_b_pct: number;
  primary_metric: CampaignExperimentMetric;
  repeated: boolean;
} | { ok: false; reason: string } {
  const experiment = campaign.experiment;
  if (!experiment) return { ok: false, reason: 'nessun esperimento sulla campagna' };
  if (!experimentIsLive(experiment)) return { ok: false, reason: 'esperimento non in corso' };
  const key = (visitorKey || 'anonimo').trim().toLowerCase();
  const variant = pickVariant(experiment.id, key, experiment.split_b_pct);
  const config = experiment.variants[variant];
  const visitor = fnv1a32(`${experiment.id}:${key}`).toString(16);
  const repeated = state.marketingEvents.some(
    (e) =>
      e.type === 'experiment_exposed' &&
      e.meta.experiment_id === experiment.id &&
      e.meta.visitor === visitor,
  );
  if (!repeated) {
    logEvent(state, 'experiment_exposed', {
      userId: null,
      code: campaign.code,
      meta: {
        experiment_id: experiment.id,
        campaign_id: campaign.id,
        variant,
        bucket: stableBucket(experiment.id, key),
        visitor,
      },
    });
  }
  return {
    ok: true,
    experiment_id: experiment.id,
    variant,
    label: config.label,
    headline: config.headline,
    welcome_pct: config.welcome_pct,
    split_b_pct: experiment.split_b_pct,
    primary_metric: experiment.primary_metric,
    repeated,
  };
}

function variantResult(
  state: DbState,
  experiment: CampaignExperiment,
  campaignId: string,
  variant: ExperimentVariant,
): CampaignExperimentVariantResult {
  const config = experiment.variants[variant];
  const edges = state.referralEdges.filter(
    (e) => e.campaign_id === campaignId && e.experiment_variant === variant,
  );
  const edgeIds = new Set(edges.map((e) => e.id));
  const bookings = state.experienceBookings.filter(
    (b) => b.status === 'booked' && b.referral_edge_id && edgeIds.has(b.referral_edge_id),
  );
  const revenue = Math.round(bookings.reduce((sum, b) => sum + b.amount_eur, 0) * 100) / 100;
  const vouchers = state.vouchers.filter(
    (v) => v.campaign_id === campaignId && v.experiment_variant === variant,
  );
  const validated = edges.filter((e) => e.status === 'validated').length;
  const invites = edges.length;
  let converted = validated;
  let total = invites;
  if (experiment.primary_metric === 'revenue') {
    converted = bookings.length;
    total = invites;
  } else if (experiment.primary_metric === 'reward_redemption') {
    converted = vouchers.filter((v) => v.status === 'redeemed').length;
    total = vouchers.length;
  }
  const exposures = state.marketingEvents.filter(
    (e) => e.type === 'experiment_exposed' && e.meta.experiment_id === experiment.id && e.meta.variant === variant,
  ).length;
  return {
    variant,
    label: config.label,
    headline: config.headline,
    welcome_pct: config.welcome_pct,
    exposures,
    invites,
    validated,
    bookings: bookings.length,
    revenue,
    rewards_issued: vouchers.length,
    rewards_redeemed: vouchers.filter((v) => v.status === 'redeemed').length,
    converted,
    total,
    rate_pct: total > 0 ? Math.round((converted / total) * 1000) / 10 : 0,
    revenue_per_invite: invites > 0 ? Math.round((revenue / invites) * 100) / 100 : 0,
  };
}

/** Quadro dell'esperimento: metriche per variante, lift, confidenza, verdetto. */
export function campaignExperimentResults(state: DbState, campaign: Campaign): CampaignExperimentSummary | null {
  const experiment = campaign.experiment;
  if (!experiment) return null;
  const a = variantResult(state, experiment, campaign.id, 'A');
  const b = variantResult(state, experiment, campaign.id, 'B');
  const confidence = twoProportionConfidence(a.converted, a.total, b.converted, b.total);
  const samplesReady = a.total >= experiment.sample_goal && b.total >= experiment.sample_goal;
  const lift = relativeLift(a.rate_pct, b.rate_pct);
  const leader: ExperimentVariant | null =
    a.total === 0 && b.total === 0 ? null : b.rate_pct === a.rate_pct ? null : b.rate_pct > a.rate_pct ? 'B' : 'A';
  const ended = experiment.status === 'ended';
  const winner = experiment.winner ?? null;
  let recommendation: string;
  if (experiment.status === 'paused') {
    recommendation = 'Esperimento in pausa: le esposizioni sono sospese, i dati restano congelati.';
  } else if (ended) {
    recommendation = winner
      ? `Esperimento concluso: vince la variante ${winner}. Applica la sua copy e il suo premio a tutta la campagna.`
      : 'Esperimento concluso senza vincitore dichiarato: i dati non bastano o le varianti sono equivalenti.';
  } else if (!samplesReady) {
    recommendation = `Raccogli almeno ${experiment.sample_goal} inviti per variante: mancano ${Math.max(
      0,
      experiment.sample_goal - a.total,
    )} ad A e ${Math.max(0, experiment.sample_goal - b.total)} a B.`;
  } else if (confidence >= 95) {
    recommendation = `Dati sufficienti: la variante ${leader} è avanti con il ${confidence}% di confidenza (lift ${lift ?? 0}%). Puoi concludere l'esperimento e dichiararla vincente.`;
  } else {
    recommendation = `Dati sufficienti ma confidenza ${confidence}% (< 95%): continua a raccogliere traffico prima di decidere.`;
  }
  return {
    id: experiment.id,
    campaign_id: campaign.id,
    campaign_code: campaign.code,
    status: experiment.status,
    split_b_pct: experiment.split_b_pct,
    primary_metric: experiment.primary_metric,
    primary_metric_label: EXPERIMENT_METRIC_LABELS[experiment.primary_metric],
    sample_goal: experiment.sample_goal,
    started_at: experiment.started_at,
    updated_at: experiment.updated_at,
    ended_at: experiment.ended_at,
    winner,
    variants: { A: a, B: b },
    exposures: a.exposures + b.exposures,
    leader,
    lift_pct: lift,
    confidence,
    samples_ready: samplesReady,
    recommendation,
  };
}

function cleanHeadline(raw: string | undefined, fallback: string): string | null {
  const value = (raw ?? fallback).trim();
  if (value.length < 8 || value.length > 120) return null;
  return value;
}

/** Avvio dell'esperimento: split, metrica primaria, copy e premio delle varianti. */
export function startCampaignExperiment(
  state: DbState,
  actor: User,
  campaignKey: string,
  input: CampaignExperimentInput = {},
): { ok: true; experiment: CampaignExperiment } | { ok: false; reason: string } {
  const campaign = findCampaign(state, campaignKey);
  if (!campaign) return { ok: false, reason: 'campagna non trovata' };
  if (!canManageCampaign(state, actor, campaign)) {
    return { ok: false, reason: 'esperimento riservato alla campagna o all’organizzazione' };
  }
  if (campaign.experiment && campaign.experiment.status !== 'ended') {
    return { ok: false, reason: 'esperimento già in corso: mettilo in pausa o concludilo' };
  }
  const split = input.splitBPct ?? 50;
  if (!Number.isFinite(split) || split < 5 || split > 95) {
    return { ok: false, reason: 'split della variante B fuori intervallo (5-95%)' };
  }
  const sampleGoal = Math.round(input.sampleGoal ?? 30);
  if (!Number.isFinite(sampleGoal) || sampleGoal < 10 || sampleGoal > 100000) {
    return { ok: false, reason: 'campione per variante non valido (minimo 10 inviti)' };
  }
  const metric: CampaignExperimentMetric = input.primaryMetric ?? 'conversion_rate';
  if (!EXPERIMENT_METRIC_LABELS[metric]) return { ok: false, reason: 'metrica primaria non valida' };
  const headlineA = cleanHeadline(input.headlineA, EXPERIMENT_DEFAULT_HEADLINES.A);
  const headlineB = cleanHeadline(input.headlineB, EXPERIMENT_DEFAULT_HEADLINES.B);
  if (!headlineA || !headlineB) return { ok: false, reason: 'testo della variante troppo corto o troppo lungo (8-120 caratteri)' };
  const welcomeA = Math.round(input.welcomePctA ?? 10);
  const welcomeB = Math.round(input.welcomePctB ?? 15);
  for (const pct of [welcomeA, welcomeB]) {
    if (!Number.isFinite(pct) || pct < 5 || pct > 30) {
      return { ok: false, reason: 'premio di benvenuto della variante fuori intervallo (5-30%)' };
    }
  }
  const labelA = (input.labelA ?? 'Controllo').trim().slice(0, 40) || 'Controllo';
  const labelB = (input.labelB ?? 'Premio maggiorato').trim().slice(0, 40) || 'Premio maggiorato';
  const now = new Date().toISOString();
  const experiment: CampaignExperiment = {
    id: newId('exp'),
    status: 'running',
    split_b_pct: Math.round(split),
    primary_metric: metric,
    sample_goal: sampleGoal,
    variants: {
      A: { key: 'A', label: labelA, headline: headlineA, welcome_pct: welcomeA },
      B: { key: 'B', label: labelB, headline: headlineB, welcome_pct: welcomeB },
    },
    started_at: now,
    updated_at: now,
    ended_at: null,
    winner: null,
  };
  campaign.experiment = experiment;
  logEvent(state, 'experiment_started', {
    userId: actor.id,
    code: campaign.code,
    meta: {
      experiment_id: experiment.id,
      campaign_id: campaign.id,
      split_b_pct: experiment.split_b_pct,
      primary_metric: experiment.primary_metric,
      sample_goal: experiment.sample_goal,
      welcome_a: welcomeA,
      welcome_b: welcomeB,
    },
  });
  persistSoon(state);
  return { ok: true, experiment };
}

/** Pausa, ripresa, modifica dello split o conclusione con vincitore. */
export function updateCampaignExperiment(
  state: DbState,
  actor: User,
  campaignKey: string,
  patch: CampaignExperimentPatch,
): { ok: true; experiment: CampaignExperiment } | { ok: false; reason: string } {
  const campaign = findCampaign(state, campaignKey);
  if (!campaign) return { ok: false, reason: 'campagna non trovata' };
  const experiment = campaign.experiment;
  if (!experiment) return { ok: false, reason: 'nessun esperimento sulla campagna' };
  if (!canManageCampaign(state, actor, campaign)) {
    return { ok: false, reason: 'esperimento riservato alla campagna o all’organizzazione' };
  }
  if (experiment.status === 'ended') {
    return { ok: false, reason: 'esperimento concluso: avviane uno nuovo per continuare a testare' };
  }
  if (patch.status === 'ended') {
    if (patch.winner !== undefined && patch.winner !== null && !['A', 'B'].includes(patch.winner)) {
      return { ok: false, reason: 'vincitore non valido' };
    }
    const now = new Date().toISOString();
    experiment.status = 'ended';
    experiment.ended_at = now;
    experiment.updated_at = now;
    const summary = campaignExperimentResults(state, campaign);
    experiment.winner = patch.winner ?? (summary && summary.samples_ready ? summary.leader : null);
    logEvent(state, 'experiment_concluded', {
      userId: actor.id,
      code: campaign.code,
      meta: {
        experiment_id: experiment.id,
        campaign_id: campaign.id,
        winner: experiment.winner,
        confidence: summary?.confidence ?? null,
        lift_pct: summary?.lift_pct ?? null,
      },
    });
    persistSoon(state);
    return { ok: true, experiment };
  }
  if (patch.status && !['running', 'paused'].includes(patch.status)) {
    return { ok: false, reason: 'stato esperimento non valido' };
  }
  if (patch.splitBPct !== undefined) {
    if (!Number.isFinite(patch.splitBPct) || patch.splitBPct < 5 || patch.splitBPct > 95) {
      return { ok: false, reason: 'split della variante B fuori intervallo (5-95%)' };
    }
    experiment.split_b_pct = Math.round(patch.splitBPct);
  }
  if (patch.sampleGoal !== undefined) {
    const goal = Math.round(patch.sampleGoal);
    if (!Number.isFinite(goal) || goal < 10 || goal > 100000) {
      return { ok: false, reason: 'campione per variante non valido (minimo 10 inviti)' };
    }
    experiment.sample_goal = goal;
  }
  if (patch.headlineA !== undefined) {
    const clean = cleanHeadline(patch.headlineA, experiment.variants.A.headline);
    if (!clean) return { ok: false, reason: 'testo della variante A non valido (8-120 caratteri)' };
    experiment.variants.A.headline = clean;
  }
  if (patch.headlineB !== undefined) {
    const clean = cleanHeadline(patch.headlineB, experiment.variants.B.headline);
    if (!clean) return { ok: false, reason: 'testo della variante B non valido (8-120 caratteri)' };
    experiment.variants.B.headline = clean;
  }
  if (patch.labelB !== undefined) {
    const label = patch.labelB.trim();
    if (!label) return { ok: false, reason: 'nome della variante B non valido' };
    experiment.variants.B.label = label.slice(0, 40);
  }
  if (patch.welcomePctB !== undefined) {
    const pct = Math.round(patch.welcomePctB);
    if (!Number.isFinite(pct) || pct < 5 || pct > 30) {
      return { ok: false, reason: 'premio della variante B fuori intervallo (5-30%)' };
    }
    experiment.variants.B.welcome_pct = pct;
  }
  if (patch.status) experiment.status = patch.status;
  experiment.updated_at = new Date().toISOString();
  logEvent(state, 'experiment_updated', {
    userId: actor.id,
    code: campaign.code,
    meta: {
      experiment_id: experiment.id,
      campaign_id: campaign.id,
      status: experiment.status,
      split_b_pct: experiment.split_b_pct,
      sample_goal: experiment.sample_goal,
      welcome_b: experiment.variants.B.welcome_pct,
    },
  });
  persistSoon(state);
  return { ok: true, experiment };
}

// ── MF-09: lifecycle e comunicazioni transazionali (outbox email) ────────────

export const NOTIFICATION_KINDS: Record<
  NotificationKind,
  { category: NotificationCategory; label: string }
> = {
  claim_received: { category: 'referral', label: 'Claim ricevuto' },
  claim_confirmed: { category: 'referral', label: 'Claim confermato' },
  referral_validated: { category: 'referral', label: 'Invito validato' },
  welcome_reward: { category: 'rewards', label: 'Premio di benvenuto' },
  voucher_expiring: { category: 'rewards', label: 'Premio in scadenza' },
  voucher_used: { category: 'rewards', label: 'Premio utilizzato' },
  booking_confirmed: { category: 'bookings', label: 'Prenotazione confermata' },
  campaign_budget_alert: { category: 'campaigns', label: 'Budget campagna' },
};

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  referral: 'Referral e inviti',
  rewards: 'Premi e voucher',
  bookings: 'Prenotazioni',
  campaigns: 'Campagne',
};

export function defaultNotificationSettings(userId: string): NotificationSettings {
  return {
    user_id: userId,
    email_enabled: true,
    categories: { referral: true, rewards: true, bookings: true, campaigns: true },
  };
}

/** Preferenze dell'utente: create al primo accesso, con opt-in su tutte le categorie. */
export function getNotificationSettings(state: DbState, userId: string): NotificationSettings {
  const found = state.notificationSettings.find((s) => s.user_id === userId);
  if (found) return found;
  const created = defaultNotificationSettings(userId);
  state.notificationSettings.push(created);
  return created;
}

export function updateNotificationSettings(
  state: DbState,
  userId: string,
  patch: { email_enabled?: boolean; categories?: Partial<Record<NotificationCategory, boolean>> },
): NotificationSettings {
  const settings = getNotificationSettings(state, userId);
  if (typeof patch.email_enabled === 'boolean') settings.email_enabled = patch.email_enabled;
  if (patch.categories) {
    for (const [key, value] of Object.entries(patch.categories)) {
      if (key in settings.categories && typeof value === 'boolean') {
        settings.categories[key as NotificationCategory] = value;
      }
    }
  }
  persistSoon(state);
  return settings;
}

const formatDay = (iso: string | undefined): string => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: 'long', year: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
};

/** Testi delle comunicazioni: italiani, essenziali, senza emoji. */
export function renderNotification(
  kind: NotificationKind,
  meta: Record<string, unknown>,
): { subject: string; body: string } {
  const name = String(meta.name ?? 'un utente');
  const code = String(meta.code ?? '');
  const reward = String(meta.reward ?? 'premio');
  switch (kind) {
    case 'claim_received':
      return {
        subject: `Claim da ${name}: conferma l'invito`,
        body: `${name} si è iscritto e ha indicato il tuo codice invito ${code}. Se è corretto, conferma il claim dal tuo profilo: solo dopo la conferma l'invito può essere validato con un voto o una variante.`,
      };
    case 'claim_confirmed':
      return {
        subject: 'Invito confermato dal referrer',
        body: `Il referrer ha confermato il collegamento con il tuo account. Vota una ricetta o pubblica una variante per validare l'invito e sbloccare il premio di benvenuto.`,
      };
    case 'referral_validated':
      return {
        subject: `Invito validato: ${name}`,
        body: `${name} ha partecipato al concorso: l'invito è ora validato e conta per i tuoi livelli. Controlla il kit in /kit per invitare altre persone al tavolo.`,
      };
    case 'welcome_reward':
      return {
        subject: `Premio di benvenuto attivo: -10% per 60 giorni`,
        body: `Il premio ${reward} è nel tuo portafoglio e scade il ${formatDay(String(meta.expires_at ?? ''))}. Si usa una volta sola su una prenotazione dal catalogo esperienze; il 20% del livello resta prioritario.`,
      };
    case 'voucher_expiring':
      return {
        subject: `Il tuo premio scade il ${formatDay(String(meta.expires_at ?? ''))}`,
        body: `Hai ancora ${reward} non utilizzato. Prenota un'esperienza dal catalogo: il premio si applica al checkout e viene consumato in quel momento.`,
      };
    case 'voucher_used':
      return {
        subject: 'Premio utilizzato',
        body: `Il premio ${reward} è stato usato su ${String(meta.experience ?? 'una prenotazione')}. Il codice QR del premio non è più valido: ne resta traccia nel tuo portafoglio per audit.`,
      };
    case 'booking_confirmed':
      return {
        subject: `Prenotazione confermata: ${String(meta.experience ?? 'esperienza')}`,
        body: `La prenotazione è registrata per ${String(meta.seats ?? 1)} persone. Il QR di presenza è nel tuo account: aprirlo permette di confermare la presenza e, se hai scelto il pagamento in loco, di saldare l'importo dovuto.`,
      };
    case 'campaign_budget_alert':
      return {
        subject: `Campagna ${String(meta.campaign ?? '')}: budget quasi esaurito`,
        body: `La campagna ${String(meta.campaign ?? '')} ha impegnato l'${String(meta.percent ?? 80)}% del budget di sconti. Valuta di aumentare il budget o di mettere in pausa la campagna dalla dashboard della struttura.`,
      };
    default:
      return { subject: 'Comunicazione Marche in Tavola', body: 'Aggiornamento dal concorso.' };
  }
}

export interface QueueNotificationInput {
  userId: string;
  kind: NotificationKind;
  /** Chiave di idempotenza, una per evento (es. `claim_received:edge_123`). */
  dedupeKey: string;
  meta?: Record<string, unknown>;
  scheduledAt?: string;
}

/**
 * Accoda una comunicazione. Se l'utente ha disattivato la categoria (o tutte le
 * email) la comunicazione resta a registro come `suppressed`, senza invio.
 */
export function queueNotification(state: DbState, input: QueueNotificationInput): Notification | null {
  const user = state.users.find((u) => u.id === input.userId);
  if (!user) return null;
  if (state.notifications.some((n) => n.user_id === user.id && n.dedupe_key === input.dedupeKey)) {
    return null;
  }
  const definition = NOTIFICATION_KINDS[input.kind];
  const settings = getNotificationSettings(state, user.id);
  const meta = input.meta ?? {};
  const { subject, body } = renderNotification(input.kind, meta);
  const now = new Date().toISOString();
  const allowed = settings.email_enabled && settings.categories[definition.category];
  const notification: Notification = {
    id: newId('ntf'),
    user_id: user.id,
    kind: input.kind,
    category: definition.category,
    subject,
    body,
    email: user.email,
    status: allowed ? 'queued' : 'suppressed',
    created_at: now,
    scheduled_at: input.scheduledAt ?? now,
    sent_at: null,
    read_at: null,
    dedupe_key: input.dedupeKey,
    meta,
  };
  state.notifications.push(notification);
  logEvent(state, allowed ? 'email_queued' : 'email_suppressed', {
    userId: user.id,
    code: typeof meta.code === 'string' ? meta.code : null,
    meta: { notification_id: notification.id, kind: input.kind, category: definition.category },
  });
  persistSoon(state);
  return notification;
}

export interface DispatchResult {
  sent: number;
  pending: number;
  suppressed: number;
}

/**
 * Worker di invio (in demo: outbox persistente, nessun SMTP reale).
 * In produzione: coda + provider email, con retry e webhook di consegna.
 */
export function dispatchNotifications(state: DbState, opts: { limit?: number; userId?: string | null } = {}): DispatchResult {
  const limit = opts.limit ?? 50;
  const now = new Date().toISOString();
  const ready = state.notifications
    .filter((n) => n.status === 'queued' && n.scheduled_at <= now)
    .filter((n) => !opts.userId || n.user_id === opts.userId)
    .sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
    .slice(0, limit);
  for (const n of ready) {
    n.status = 'sent';
    n.sent_at = now;
    logEvent(state, 'email_sent', {
      userId: n.user_id,
      meta: { notification_id: n.id, kind: n.kind, provider: 'outbox-demo' },
    });
  }
  if (ready.length) persistSoon(state);
  return {
    sent: ready.length,
    pending: state.notifications.filter((n) => n.status === 'queued' && (!opts.userId || n.user_id === opts.userId)).length,
    suppressed: state.notifications.filter((n) => n.status === 'suppressed' && (!opts.userId || n.user_id === opts.userId)).length,
  };
}

export interface NotificationView extends Notification {
  kind_label: string;
  category_label: string;
}

export function listNotifications(
  state: DbState,
  userId: string,
  filter: { category?: NotificationCategory | null; limit?: number } = {},
): NotificationView[] {
  return state.notifications
    .filter((n) => n.user_id === userId)
    .filter((n) => !filter.category || n.category === filter.category)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, filter.limit ?? 50)
    .map((n) => ({
      ...n,
      kind_label: NOTIFICATION_KINDS[n.kind].label,
      category_label: NOTIFICATION_CATEGORY_LABELS[n.category],
    }));
}

export function notificationSummary(state: DbState, userId: string) {
  const mine = state.notifications.filter((n) => n.user_id === userId);
  return {
    total: mine.length,
    queued: mine.filter((n) => n.status === 'queued').length,
    sent: mine.filter((n) => n.status === 'sent').length,
    suppressed: mine.filter((n) => n.status === 'suppressed').length,
    unread: mine.filter((n) => !n.read_at).length,
    byKind: mine.reduce<Record<string, number>>((acc, n) => {
      acc[n.kind] = (acc[n.kind] ?? 0) + 1;
      return acc;
    }, {}),
  };
}

export function markNotificationsRead(state: DbState, userId: string, ids?: string[]): number {
  const now = new Date().toISOString();
  let marked = 0;
  for (const n of state.notifications) {
    if (n.user_id !== userId || n.read_at) continue;
    if (ids && !ids.includes(n.id)) continue;
    n.read_at = now;
    marked += 1;
  }
  if (marked) persistSoon(state);
  return marked;
}

/** Promemoria di scadenza premi: una sola comunicazione per voucher, a 7 giorni. */
export function queueVoucherExpiryReminders(state: DbState): number {
  const now = Date.now();
  const horizon = addDays(new Date(), 7);
  let queued = 0;
  for (const v of state.vouchers) {
    if (v.status !== 'issued' || !v.expires_at) continue;
    if (v.expires_at < new Date(now).toISOString() || v.expires_at > horizon) continue;
    const created = queueNotification(state, {
      userId: v.user_id,
      kind: 'voucher_expiring',
      dedupeKey: `voucher_expiring:${v.id}`,
      meta: {
        voucher_id: v.id,
        reward: v.reward_type === 'welcome_10_percent' ? 'premio di benvenuto -10%' : v.reward_type === 'discount_20_percent' ? 'sconto 20%' : 'pernottamento gratuito',
        expires_at: v.expires_at,
      },
    });
    if (created) queued += 1;
  }
  return queued;
}

// ── Eventi di funnel marketing (MF-10) ───────────────────────────────────────

const MAX_MARKETING_EVENTS = 5000;
/** Attribuzione staff-assisted: finestra più ampia, la struttura verifica di persona. */
const STAFF_ATTRIBUTION_WINDOW_DAYS = 180;

export function logEvent(
  state: DbState,
  type: MarketingEvent['type'],
  input: { userId?: string | null; code?: string | null; channel?: AttributionMethod | null; meta?: Record<string, unknown> },
): void {
  state.marketingEvents.push({
    id: newId('evt'),
    type,
    user_id: input.userId ?? null,
    code: input.code ?? null,
    channel: input.channel ?? null,
    at: new Date().toISOString(),
    meta: input.meta ?? {},
  });
  if (state.marketingEvents.length > MAX_MARKETING_EVENTS) {
    state.marketingEvents.splice(0, state.marketingEvents.length - MAX_MARKETING_EVENTS);
  }
}

// ── Ricette: punteggi e classifica ────────────────────────────────────────────

export interface RecipeScores {
  votes: number;
  technicalAvg: number;
  ugcCount: number;
  ugcLikes: number;
  vipEndorsements: number;
  composite: number;
}

export function recipeScores(state: DbState, recipeId: string): RecipeScores {
  const votes = state.votes.filter((v) => v.recipe_id === recipeId).length;
  const evals = state.evaluations.filter((e) => e.recipe_id === recipeId);
  const technicalAvg = averageTechnicalScore(evals);
  const ugcs = state.ugcVariations.filter((u) => u.base_recipe_id === recipeId);
  const ugcLikes = ugcs.reduce((s, u) => s + u.likes, 0);
  // Endorsement VIP: valutazioni di opinion leader / chef / critici
  const vipIds = new Set(state.users.filter((u) => ['opinion_leader', 'pro_chef', 'press_critic'].includes(u.role)).map((u) => u.id));
  const vipEndorsements = evals.filter((e) => vipIds.has(e.evaluator_id)).length;
  return {
    votes,
    technicalAvg,
    ugcCount: ugcs.length,
    ugcLikes,
    vipEndorsements,
    composite: compositeScore({ votes, ugcVariations: ugcs.length, ugcLikes, vipEndorsements, technicalAvg }),
  };
}

export function leaderboard(state: DbState): Array<{ recipe: Recipe; scores: RecipeScores }> {
  return state.recipes
    .map((recipe) => ({ recipe, scores: recipeScores(state, recipe.id) }))
    .sort((a, b) => b.scores.composite - a.scores.composite);
}

/** Validazione tracciata di un invito: stato, peso, timestamp e sorgente (§4.3). */
export function markReferralValidated(
  edge: ReferralEdge,
  source: 'vote' | 'ugc' | 'vip_invite',
  when: string = new Date().toISOString(),
): void {
  if (edge.status === 'validated') return;
  // MF-02: un claim vale solo dopo la conferma del referrer.
  if (edge.method === 'claim' && !edge.claim_confirmed_at) return;
  edge.status = 'validated';
  edge.impact_weight = edge.depth_level === 1 ? 1 : 0.5;
  edge.validated_at = when;
  edge.validation_source = source;
}

// ── Voto + validazione referral + tier + voucher ──────────────────────────────

export interface VoteResult {
  ok: boolean;
  reason?: string;
  voteId?: string;
  tier: Tier | null;
  newVouchers: RewardVoucher[];
  newBadges: Badge[];
  referralValidated: boolean;
}

function issueBadge(state: DbState, userId: string, code: string, label: string, type: Badge['type'], meta: Record<string, unknown>): Badge | null {
  if (state.badges.some((b) => b.user_id === userId && b.code === code)) return null;
  const id = newId('badge');
  const badge: Badge = {
    id,
    user_id: userId,
    type,
    code,
    label,
    metadata_json: meta,
    // Token firmato HMAC completo: il badge è verificabile pubblicamente (§4.2)
    verification_hash: signToken({ kind: 'verifiable_certificate', badge_id: id, user_id: userId, code }),
    issued_at: new Date().toISOString(),
  };
  state.badges.push(badge);
  return badge;
}

function issueVouchers(state: DbState, user: User, tier: Tier | null): RewardVoucher[] {
  const toIssue = vouchersForTier(tier, state.vouchers, user.id);
  const issued: RewardVoucher[] = [];
  // Circuito aderente: se l'utente ha votato una ricetta, il voucher sconto è
  // spendibile presso la struttura di quella ricetta (fallback: circuito).
  const lastVote = [...state.votes].reverse().find((v) => v.user_id === user.id);
  const votedRecipe = lastVote ? state.recipes.find((r) => r.id === lastVote.recipe_id) : undefined;
  const venueOfVote = votedRecipe?.venue_id ?? null;
  for (const t of toIssue) {
    const now = new Date();
    const v: RewardVoucher = {
      id: newId('vou'),
      user_id: user.id,
      venue_id: t.venue_id ?? (t.reward_type === 'discount_20_percent' ? venueOfVote : null),
      reward_type: t.reward_type,
      qr_token: '',
      status: 'issued',
      issued_at: now.toISOString(),
      redeemed_at: null,
      expires_at: addDays(now, VOUCHER_TTL_DAYS[t.reward_type] ?? 90),
      used_on_booking_id: null,
      value_pct: t.reward_type === 'discount_20_percent' ? 20 : 100,
      campaign_id: null,
      experiment_variant: null,
    };
    v.qr_token = signToken({ kind: 'voucher', voucher_id: v.id });
    state.vouchers.push(v);
    issued.push(v);
    logEvent(state, 'voucher_issued', {
      userId: user.id,
      meta: { voucher_id: v.id, reward_type: v.reward_type, expires_at: v.expires_at },
    });
  }
  return issued;
}

/**
 * MF-06: premio di benvenuto all'invitato, una sola volta, quando il referral
 * viene validato (primo voto o prima variante). 10% sulla prima esperienza.
 */
export function grantWelcomeReward(state: DbState, user: User): RewardVoucher | null {
  const incoming = state.referralEdges.find(
    (e) => e.referred_id === user.id && e.status === 'validated',
  );
  if (!incoming) return null;
  if (state.vouchers.some((v) => v.user_id === user.id && v.reward_type === 'welcome_10_percent')) return null;
  // MF-07: il premio di benvenuto è finanziato dalla campagna, che ha cap e budget.
  const campaignId = incoming.campaign_id;
  const room = campaignRewardRoom(state, campaignId);
  if (!room.room) {
    const campaign = campaignId ? state.campaigns.find((c) => c.id === campaignId) : null;
    logEvent(state, campaign?.reward_cap && room.capLeft === 0 ? 'campaign_cap_reached' : 'campaign_budget_exhausted', {
      userId: user.id,
      code: campaign?.code ?? null,
      meta: { campaign_id: campaignId, cap_left: room.capLeft, budget_left: room.budgetLeft },
    });
    return null;
  }
  const campaign = campaignId ? state.campaigns.find((c) => c.id === campaignId) ?? null : null;
  if (campaign && !campaignAcceptsInvites(campaign)) {
    logEvent(state, 'campaign_budget_exhausted', {
      userId: user.id,
      code: campaign.code,
      meta: { campaign_id: campaign.id, reason: 'campagna non attiva' },
    });
    return null;
  }
  const now = new Date();
  // MF-12: la variante A/B decide il valore del premio di benvenuto.
  const variantKey = incoming.experiment_variant ?? null;
  const variantCfg = campaign?.experiment && variantKey ? campaign.experiment.variants[variantKey] : null;
  const welcomePct = variantCfg?.welcome_pct ?? 10;
  const voucher: RewardVoucher = {
    id: newId('vou'),
    user_id: user.id,
    venue_id: campaign?.venue_id ?? null,
    reward_type: 'welcome_10_percent',
    qr_token: '',
    status: 'issued',
    issued_at: now.toISOString(),
    redeemed_at: null,
    expires_at: addDays(now, VOUCHER_TTL_DAYS.welcome_10_percent),
    used_on_booking_id: null,
    value_pct: welcomePct,
    campaign_id: campaign?.id ?? null,
    experiment_variant: variantKey,
  };
  voucher.qr_token = signToken({ kind: 'voucher', voucher_id: voucher.id });
  state.vouchers.push(voucher);
  logEvent(state, 'voucher_issued', {
    userId: user.id,
    code: campaign?.code ?? null,
    meta: {
      voucher_id: voucher.id,
      reward_type: voucher.reward_type,
      reason: 'welcome',
      campaign_id: voucher.campaign_id,
      value_pct: voucher.value_pct,
      experiment_variant: voucher.experiment_variant,
    },
  });
  // MF-09: avviso all'invitato e, se la campagna è vicina al limite, al referente.
  queueNotification(state, {
    userId: user.id,
    kind: 'welcome_reward',
    dedupeKey: `welcome_reward:${voucher.id}`,
    meta: { voucher_id: voucher.id, expires_at: voucher.expires_at, reward: `premio di benvenuto -${welcomePct}%` },
  });
  if (campaign) {
    const used = campaignBudgetUsed(state, campaign.id);
    const percent = campaign.budget_eur > 0 ? Math.round((used / campaign.budget_eur) * 100) : 0;
    if (percent >= 80) {
      queueNotification(state, {
        userId: campaign.referrer_user_id,
        kind: 'campaign_budget_alert',
        dedupeKey: `campaign_budget_alert:${campaign.id}`,
        meta: { campaign: campaign.name, percent, campaign_id: campaign.id, budget_used: used, budget_eur: campaign.budget_eur },
      });
    }
  }
  return voucher;
}

/** Ricalcola tier di un utente, emette badge/voucher mancanti. */
export function refreshTier(state: DbState, user: User): { tier: Tier | null; newVouchers: RewardVoucher[]; newBadges: Badge[] } {
  const stats = computeReferralStats(user.id, state.referralEdges, usersById(state));
  const hasVote = state.votes.some((v) => v.user_id === user.id);
  const tier = evaluateTier(stats, hasVote);
  const newBadges: Badge[] = [];
  if (tier) {
    const b = issueBadge(state, user.id, TIER_BADGE_CODES[tier], TIER_LABELS[tier], 'badge', {
      direct: stats.directValidated,
      depth2: stats.depth2Validated,
      vip: stats.vipInNetwork,
    });
    if (b) newBadges.push(b);
    // Distintivi di impatto rete
    if (stats.vipInNetwork) {
      const scout = issueBadge(state, user.id, 'TALENT_SCOUT', 'Scopritore di Talenti', 'impact_distinction', { vip_user_id: stats.vipUserId });
      if (scout) newBadges.push(scout);
    }
    if (stats.depth2Validated >= 3) {
      const domino = issueBadge(state, user.id, 'EFFETTO_DOMINO', 'Effetto Domino', 'impact_distinction', { depth2: stats.depth2Validated });
      if (domino) newBadges.push(domino);
    }
    // Passaporto delle 5 Province: voti in tutte le province
    const votedProvinces = new Set(
      state.votes.filter((v) => v.user_id === user.id).map((v) => state.recipes.find((r) => r.id === v.recipe_id)?.province_origin),
    );
    if (votedProvinces.size >= 5) {
      const pass = issueBadge(state, user.id, 'PASSAPORTO_5_PROVINCE', 'Passaporto delle 5 Province', 'impact_distinction', { provinces: [...votedProvinces] });
      if (pass) newBadges.push(pass);
    }
  }
  const newVouchers = issueVouchers(state, user, tier);
  user.status_tier = tier;
  return { tier, newVouchers, newBadges };
}

export function castVote(state: DbState, user: User, recipeId: string, deviceId: string): VoteResult {
  const check = canVote(state.votes, user.id, recipeId);
  if (!check.ok) return { ok: false, reason: check.reason, tier: user.status_tier, newVouchers: [], newBadges: [], referralValidated: false };

  const vote = { id: newId('vote'), user_id: user.id, recipe_id: recipeId, device_id: deviceId, created_at: new Date().toISOString() };
  state.votes.push(vote);
  user.xp_points += xpForAction('vote');

  // Validazione referral: l'invitato diventa validated quando vota (o pubblica UGC)
  let referralValidated = false;
  const pending = state.referralEdges.find((e) => e.referred_id === user.id && e.status === 'pending');
  if (pending) {
    const ref = canRefer(pending.referrer_id, user.id);
    if (ref.ok) {
      markReferralValidated(pending, 'vote', vote.created_at);
      referralValidated = true;
      logEvent(state, 'referral_validated', {
        userId: user.id,
        code: referralCodeOf(state, pending.referrer_id),
        channel: pending.method,
        meta: { edge_id: pending.id, source: 'vote' },
      });
      queueNotification(state, {
        userId: pending.referrer_id,
        kind: 'referral_validated',
        dedupeKey: `referral_validated:${pending.id}`,
        meta: { name: maskName(user.name), edge_id: pending.id, source: 'vote' },
      });
      const referrer = state.users.find((u) => u.id === pending.referrer_id);
      if (referrer) referrer.xp_points += xpForAction('referral_validated');
    }
  }
  // MF-06: l'invitato riceve il premio di benvenuto appena validato.
  if (referralValidated) grantWelcomeReward(state, user);

  // Aggiorna tier del votante e (se referral validato) del referrer
  const mine = refreshTier(state, user);
  let referrerVouchers: RewardVoucher[] = [];
  let referrerBadges: Badge[] = [];
  if (referralValidated && pending) {
    const referrer = state.users.find((u) => u.id === pending.referrer_id);
    if (referrer) {
      const r = refreshTier(state, referrer);
      referrerVouchers = r.newVouchers;
      referrerBadges = r.newBadges;
    }
  }

  persistSoon(state);
  return {
    ok: true,
    voteId: vote.id,
    tier: mine.tier,
    newVouchers: [...mine.newVouchers, ...referrerVouchers],
    newBadges: [...mine.newBadges, ...referrerBadges],
    referralValidated,
  };
}

// ── Registrazione con referral ────────────────────────────────────────────────

export interface RegisterResult {
  ok: boolean;
  reason?: string;
  user?: User;
  edge?: ReferralEdge;
  /** MF-01: problema di attribuzione da mostrare all'invitato (l'iscrizione non si blocca). */
  referralIssue?: 'not_found' | 'self' | 'already';
  normalizedCode?: string;
  referrerName?: string;
  /** MF-07: campagna riconosciuta dal codice dedicato. */
  campaign?: { id: string; code: string; name: string };
}

export function registerWithReferral(
  state: DbState,
  input: {
    name: string;
    email: string;
    referralCode?: string;
    deviceId: string;
    method?: AttributionMethod;
  },
): RegisterResult {
  if (state.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
    return { ok: false, reason: 'email già registrata' };
  }
  if (deviceAccountCount(state.users, input.deviceId) >= MAX_ACCOUNTS_PER_DEVICE) {
    return { ok: false, reason: 'limite anti-sybil: troppi account da questo dispositivo' };
  }
  const code = normalizeReferralCode(input.referralCode);
  const resolved = code ? resolveCode(state, code) : { referrer: null, campaign: null };
  const referrer = resolved.referrer;
  const campaign = resolved.campaign;
  // MF-12: la variante è stabile perché deriva dal device, come la landing.
  const experimentVariant = experimentVariantFor(campaign, input.deviceId);

  const user: User = {
    id: newId('u'),
    name: input.name,
    email: input.email,
    role: 'user',
    referral_code: newReferralCode(state.users.map((u) => u.referral_code)),
    xp_points: 0,
    status_tier: null,
    device_id: input.deviceId,
    email_verified: true,
    created_at: new Date().toISOString(),
  };
  state.users.push(user);

  let edge: ReferralEdge | undefined;
  let referralIssue: RegisterResult['referralIssue'];
  if (code) {
    if (!referrer) {
      referralIssue = 'not_found';
      logEvent(state, 'code_invalid', { userId: user.id, code, channel: input.method ?? 'manual', meta: { reason: 'not_found' } });
    } else if (!canRefer(referrer.id, user.id).ok) {
      referralIssue = 'self';
      logEvent(state, 'code_invalid', { userId: user.id, code, channel: input.method ?? 'manual', meta: { reason: 'self' } });
    } else {
      edge = {
        id: newId('edge'),
        referrer_id: referrer.id,
        referred_id: user.id,
        depth_level: 1,
        invited_role: null,
        status: 'pending',
        impact_weight: 0,
        token: signToken({ kind: 'referral', referrer_id: referrer.id, referred_id: user.id }),
        created_at: new Date().toISOString(),
        validated_at: null,
        validation_source: null,
        method: input.method ?? 'manual',
        claim_confirmed_at: null,
        claim_confirmed_by: null,
        converted_at: null,
        attributed_venue_id: campaign?.venue_id ?? null,
        campaign_id: campaign?.id ?? null,
        experiment_variant: experimentVariant,
      };
      state.referralEdges.push(edge);
      logEvent(state, 'register_with_code', {
        userId: user.id,
        code: campaign?.code ?? referrer.referral_code,
        channel: edge.method,
        meta: {
          edge_id: edge.id,
          referrer_id: referrer.id,
          campaign_id: campaign?.id ?? null,
          campaign_code: campaign?.code ?? null,
          experiment_variant: edge.experiment_variant,
        },
      });
    }
  }

  persistSoon(state);
  return {
    ok: true,
    user,
    edge,
    referralIssue,
    normalizedCode: code || undefined,
    referrerName: referrer ? maskName(referrer.name) : undefined,
    campaign: campaign ? { id: campaign.id, code: campaign.code, name: campaign.name } : undefined,
  };
}

/** MF-01: verifica pubblica di un codice, con nome abbreviato (privacy). */
export function resolveReferralCode(state: DbState, rawCode: string) {
  const code = normalizeReferralCode(rawCode);
  if (!code || code.length < 4) return { valid: false as const, reason: 'codice troppo corto' };
  const { referrer, campaign } = resolveCode(state, code);
  if (!referrer) return { valid: false as const, reason: 'codice non riconosciuto' };
  return {
    valid: true as const,
    code: campaign ? campaign.code : referrer.referral_code,
    referrerName: maskName(referrer.name),
    tier: referrer.status_tier,
    kind: campaign ? ('campaign' as const) : ('referral' as const),
    campaign: campaign
      ? {
          id: campaign.id,
          name: campaign.name,
          kind: campaign.kind,
          kindLabel: CAMPAIGN_KIND_LABELS[campaign.kind],
          acceptsInvites: campaignAcceptsInvites(campaign),
        }
      : null,
  };
}

// ── MF-02: claim post-iscrizione (conversioni in presenza) ─────────────────────

export function hasIncomingEdge(state: DbState, userId: string): boolean {
  return state.referralEdges.some((e) => e.referred_id === userId);
}

export interface ClaimOptions {
  method?: AttributionMethod;
  venueId?: string | null;
  actorId?: string | null;
  /** Attribuzione confermata sul posto dal personale: il claim è già confermato. */
  autoConfirm?: boolean;
  /** MF-07: campagna passata esplicitamente dal flusso (es. QR dedicato). */
  campaignId?: string | null;
}

export function claimReferral(
  state: DbState,
  user: User,
  rawCode: string,
  opts: ClaimOptions = {},
): { ok: boolean; reason?: string; edge?: ReferralEdge; referrerName?: string } {
  const method: AttributionMethod = opts.method ?? 'claim';
  if (hasIncomingEdge(state, user.id)) {
    return { ok: false, reason: 'utente già attribuito a un referrer' };
  }
  const windowDays = method === 'staff' ? STAFF_ATTRIBUTION_WINDOW_DAYS : CLAIM_WINDOW_DAYS;
  const ageDays = (Date.now() - new Date(user.created_at).getTime()) / (24 * 60 * 60 * 1000);
  if (ageDays > windowDays) {
    return {
      ok: false,
      reason:
        method === 'staff'
          ? `attribuzione in struttura ammessa entro ${windowDays} giorni dall'iscrizione`
          : `finestra di claim scaduta (${windowDays} giorni dall'iscrizione)`,
    };
  }
  const { referrer, campaign } = resolveCode(state, rawCode);
  if (!referrer) return { ok: false, reason: 'codice non riconosciuto' };
  if (!canRefer(referrer.id, user.id).ok) return { ok: false, reason: 'non puoi invitare te stesso' };
  // Solo il claim autonomo richiede dispositivi diversi: lo staff verifica di persona.
  if (method !== 'staff' && state.users.find((u) => u.id === referrer.id)?.device_id === user.device_id) {
    return { ok: false, reason: 'claim non ammesso dallo stesso dispositivo del referrer' };
  }
  if (
    state.referralEdges.some(
      (e) => e.referred_id === user.id && e.method === 'claim' && !e.claim_confirmed_at,
    )
  ) {
    return { ok: false, reason: 'claim già inviato, in attesa di conferma' };
  }

  const now = new Date().toISOString();
  const edge: ReferralEdge = {
    id: newId('edge'),
    referrer_id: referrer.id,
    referred_id: user.id,
    depth_level: 1,
    invited_role: null,
    status: 'pending',
    impact_weight: 0,
    token: signToken({ kind: 'referral', referrer_id: referrer.id, referred_id: user.id }),
    created_at: now,
    validated_at: null,
    validation_source: null,
    method,
    claim_confirmed_at: opts.autoConfirm ? now : null,
    claim_confirmed_by: opts.autoConfirm ? (opts.actorId ?? null) : null,
    converted_at: null,
    attributed_venue_id: opts.venueId ?? campaign?.venue_id ?? null,
    campaign_id: campaign?.id ?? opts.campaignId ?? null,
    // MF-12: variante coerente con quella mostrata sulla landing della campagna.
    experiment_variant: experimentVariantFor(
      campaign ?? (opts.campaignId ? state.campaigns.find((c) => c.id === opts.campaignId) ?? null : null),
      user.device_id,
    ),
  };
  state.referralEdges.push(edge);

  // Se il claim arriva già confermato, si valida subito quando c'è attività.
  if (edge.claim_confirmed_at) {
    const voted = state.votes.find((v) => v.user_id === user.id);
    const ugc = state.ugcVariations.find((g) => g.author_user_id === user.id);
    if (voted) markReferralValidated(edge, 'vote', voted.created_at);
    else if (ugc) markReferralValidated(edge, 'ugc', ugc.created_at);
    if (edge.status === 'validated') grantWelcomeReward(state, user);
  }

  logEvent(state, 'claim_submitted', {
    userId: user.id,
    code: campaign?.code ?? referrer.referral_code,
    channel: method,
    meta: {
      edge_id: edge.id,
      referrer_id: referrer.id,
      venue_id: opts.venueId ?? null,
      campaign_id: edge.campaign_id,
      campaign_code: campaign?.code ?? null,
      experiment_variant: edge.experiment_variant,
    },
  });
  // MF-09: il referrer deve confermare il claim; se è già confermato non serve avvisarlo.
  if (!opts.autoConfirm) {
    queueNotification(state, {
      userId: referrer.id,
      kind: 'claim_received',
      dedupeKey: `claim_received:${edge.id}`,
      meta: {
        name: maskName(user.name),
        code: campaign?.code ?? referrer.referral_code,
        edge_id: edge.id,
        expires_at: addDays(new Date(user.created_at), CLAIM_WINDOW_DAYS),
      },
    });
  }
  persistSoon(state);
  return { ok: true, edge, referrerName: maskName(referrer.name) };
}

/** MF-03: claim dal QR del tavolo (l'invitato è già registrato). */
export function claimOnsiteFromTable(
  state: DbState,
  user: User,
  rawCode: string,
  tableToken: string | null,
) {
  let venueId: string | null = null;
  if (tableToken) {
    const payload = verifyToken<{ kind: string; venue_id?: string }>(tableToken);
    if (!payload || payload.kind !== 'table_qr') {
      return { ok: false as const, reason: 'QR del tavolo non valido: chiedi al personale' };
    }
    venueId = payload.venue_id ?? null;
  }
  return claimReferral(state, user, rawCode, { method: 'staff', venueId, autoConfirm: false });
}

/** MF-03: attribuzione staff-assisted dalla dashboard (PIN giornaliero). */
export function staffAttribution(
  state: DbState,
  actorId: string,
  venueId: string,
  referrerCode: string,
  customerRef: string,
  pin: string,
) {
  const venue = state.venues.find((v) => v.id === venueId);
  if (!venue) return { ok: false as const, reason: 'struttura non trovata' };
  const actor = state.users.find((u) => u.id === actorId);
  if (!actor || !canOperateVenue(state, actor, venue.id)) {
    return { ok: false as const, reason: 'attribuzione riservata alla struttura' };
  }
  if (normalizeReferralCode(pin) !== dailyPin(venueId)) {
    return { ok: false as const, reason: 'PIN giornaliero non valido' };
  }
  const needle = customerRef.trim().toLowerCase();
  if (!needle) return { ok: false as const, reason: 'email o codice cliente mancante' };
  const customer = state.users.find(
    (u) => u.email.toLowerCase() === needle || normalizeReferralCode(u.referral_code) === normalizeReferralCode(customerRef),
  );
  if (!customer) return { ok: false as const, reason: 'cliente non trovato: serve un account' };
  if (customer.id === actorId) return { ok: false as const, reason: 'non puoi attribuire te stesso' };
  if (hasIncomingEdge(state, customer.id)) {
    return { ok: false as const, reason: 'cliente già attribuito a un referrer' };
  }
  const { referrer, campaign } = resolveCode(state, referrerCode);
  if (!referrer) return { ok: false as const, reason: 'codice invito o campagna non riconosciuto' };
  if (referrer.id === customer.id) return { ok: false as const, reason: 'il cliente non può essere il proprio referrer' };

  const res = claimReferral(state, customer, campaign ? campaign.code : referrer.referral_code, {
    method: 'staff',
    venueId,
    actorId,
    autoConfirm: true,
  });
  if (!res.ok) return { ok: false as const, reason: res.reason };
  logEvent(state, 'claim_confirmed', {
    userId: customer.id,
    code: referrer.referral_code,
    channel: 'staff',
    meta: { edge_id: res.edge!.id, venue_id: venueId, by: actorId, staff: true },
  });
  persistSoon(state);
  return {
    ok: true as const,
    edge: res.edge!,
    customer: { id: customer.id, name: maskName(customer.name) },
  };
}

/** Elenco utenti demo per il selettore identità: mai email o dati di contatto. */
export function demoUsers(state: DbState) {
  return state.users.map((u) => ({
    id: u.id,
    name: u.name,
    role: u.role,
    status_tier: u.status_tier,
    referral_code: u.referral_code,
  }));
}

/** PIN del giorno visibile alla struttura (MF-03). */
export function venueDailyPin(state: DbState, venueId: string, actorId: string) {
  const venue = state.venues.find((v) => v.id === venueId);
  if (!venue) return { ok: false as const, reason: 'struttura non trovata' };
  const actor = state.users.find((u) => u.id === actorId);
  if (!actor || !canManageVenue(state, actor, venue.id)) {
    return { ok: false as const, reason: 'PIN visibile solo a chi gestisce la struttura' };
  }
  return { ok: true as const, pin: dailyPin(venueId), date: new Date().toISOString().slice(0, 10) };
}

export function listClaims(state: DbState, referrerId: string) {
  return state.referralEdges
    .filter((e) => e.referrer_id === referrerId && e.method === 'claim')
    .map((e) => {
      const u = state.users.find((x) => x.id === e.referred_id);
      const hasActivity =
        state.votes.some((v) => v.user_id === e.referred_id) ||
        state.ugcVariations.some((g) => g.author_user_id === e.referred_id);
      return {
        edge_id: e.id,
        referred_name: u ? maskName(u.name) : 'Utente',
        status: e.status,
        confirmed: Boolean(e.claim_confirmed_at),
        has_activity: hasActivity,
        created_at: e.created_at,
      };
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export function confirmReferralClaim(
  state: DbState,
  edgeId: string,
  referrerId: string,
): { ok: boolean; reason?: string; edge?: ReferralEdge; validated?: boolean } {
  const edge = state.referralEdges.find((e) => e.id === edgeId);
  if (!edge) return { ok: false, reason: 'claim non trovato' };
  if (edge.referrer_id !== referrerId) return { ok: false, reason: 'claim non tuo' };
  if (edge.method !== 'claim') return { ok: false, reason: 'questo invito non è un claim' };
  if (edge.claim_confirmed_at) return { ok: true, edge, validated: edge.status === 'validated' };

  edge.claim_confirmed_at = new Date().toISOString();
  edge.claim_confirmed_by = referrerId;
  queueNotification(state, {
    userId: edge.referred_id,
    kind: 'claim_confirmed',
    dedupeKey: `claim_confirmed:${edge.id}`,
    meta: { edge_id: edge.id, referrer: maskName(state.users.find((u) => u.id === referrerId)?.name ?? '') },
  });
  // Se l'invitato ha già votato o pubblicato UGC, il claim si valida subito.
  const voted = state.votes.find((v) => v.user_id === edge.referred_id);
  const ugc = state.ugcVariations.find((g) => g.author_user_id === edge.referred_id);
  let validated = false;
  if (voted) {
    markReferralValidated(edge, 'vote', voted.created_at);
    validated = true;
  } else if (ugc) {
    markReferralValidated(edge, 'ugc', ugc.created_at);
    validated = true;
  }
  if (validated) {
    const invited = state.users.find((u) => u.id === edge.referred_id);
    queueNotification(state, {
      userId: edge.referrer_id,
      kind: 'referral_validated',
      dedupeKey: `referral_validated:${edge.id}`,
      meta: { name: maskName(invited?.name ?? ''), edge_id: edge.id, source: 'claim' },
    });
    if (invited) grantWelcomeReward(state, invited);
  }
  logEvent(state, 'claim_confirmed', {
    userId: edge.referred_id,
    code: referralCodeOf(state, referrerId),
    channel: 'claim',
    meta: { edge_id: edge.id, validated },
  });
  persistSoon(state);
  return { ok: true, edge, validated };
}

// ── UGC ───────────────────────────────────────────────────────────────────────

export function createUgc(
  state: DbState,
  input: {
    baseRecipeId: string;
    authorId: string;
    title: string;
    modifiedIngredients: Array<{ name: string; producer: string; certification: string | null; province: string; quantity?: string }>;
    modifiedTechniques: string[];
    tastingNotes: string;
    mediaUrls: string[];
    challengeId?: string | null;
  },
) {
  const author = state.users.find((u) => u.id === input.authorId);
  if (!author) return { ok: false as const, reason: 'autore non trovato' };
  const base = state.recipes.find((r) => r.id === input.baseRecipeId);
  if (!base) return { ok: false as const, reason: 'ricetta base non trovata' };

  // Sfida di Variazione: si può partecipare solo a sfide aperte sulla ricetta
  let challengeId: string | null = null;
  if (input.challengeId) {
    const challenge = state.variationChallenges.find((c) => c.id === input.challengeId);
    if (!challenge) return { ok: false as const, reason: 'sfida non trovata' };
    if (challenge.recipe_id !== input.baseRecipeId) {
      return { ok: false as const, reason: 'la sfida non riguarda questa ricetta' };
    }
    if (challenge.status !== 'open') return { ok: false as const, reason: 'sfida già chiusa' };
    challengeId = challenge.id;
  }

  const variation = {
    id: newId('ugc'),
    base_recipe_id: input.baseRecipeId,
    author_user_id: input.authorId,
    title: input.title,
    modified_ingredients: input.modifiedIngredients.map((i) => ({
      name: i.name,
      producer: i.producer,
      certification: (i.certification as 'DOP' | 'IGP' | 'Slow Food' | 'Locale' | null) ?? null,
      province: i.province as 'PU' | 'AN' | 'MC' | 'FM' | 'AP',
      quantity: i.quantity,
    })),
    modified_techniques: input.modifiedTechniques,
    tasting_notes: input.tastingNotes,
    media_urls: input.mediaUrls,
    adopted_by_venue: false,
    challenge_id: challengeId,
    likes: 0,
    created_at: new Date().toISOString(),
  };
  state.ugcVariations.push(variation);
  author.xp_points += xpForAction('ugc');

  // Community Chef: ≥2 varianti pubblicate
  const myVars = state.ugcVariations.filter((u) => u.author_user_id === author.id);
  let newBadge: Badge | null = null;
  if (myVars.length >= 2 && author.role === 'user') {
    author.role = 'community_chef';
    newBadge = issueBadge(state, author.id, 'COMMUNITY_CHEF', 'Community Chef', 'badge', { variations: myVars.length });
  }

  // Validazione referral anche via UGC (§4.3)
  const pending = state.referralEdges.find((e) => e.referred_id === author.id && e.status === 'pending');
  if (pending) {
    const before = pending.status;
    markReferralValidated(pending, 'ugc', variation.created_at);
    if (before !== 'validated' && pending.status === 'validated') {
      queueNotification(state, {
        userId: pending.referrer_id,
        kind: 'referral_validated',
        dedupeKey: `referral_validated:${pending.id}`,
        meta: { name: maskName(author.name), edge_id: pending.id, source: 'ugc' },
      });
      grantWelcomeReward(state, author);
    }
    const referrer = state.users.find((u) => u.id === pending.referrer_id);
    if (referrer) refreshTier(state, referrer);
  }
  refreshTier(state, author);
  persistSoon(state);
  return { ok: true as const, variation, newBadge };
}

export function adoptUgc(state: DbState, variationId: string, venueId: string) {
  const v = state.ugcVariations.find((u) => u.id === variationId);
  if (!v) return { ok: false as const, reason: 'variante non trovata' };
  const recipe = state.recipes.find((r) => r.id === v.base_recipe_id);
  if (!recipe || recipe.venue_id !== venueId) return { ok: false as const, reason: 'la variante non appartiene a una ricetta di questa struttura' };
  v.adopted_by_venue = true;
  if (!recipe.fuori_menu.includes(v.title)) recipe.fuori_menu.push(v.title);
  persistSoon(state);
  return { ok: true as const, variation: v, recipe };
}

// ── Inviti VIP ────────────────────────────────────────────────────────────────

export function createVipInvite(
  state: DbState,
  input: { senderId: string; senderKind: 'venue' | 'user'; inviteeEmail: string; inviteeName: string; targetRole: 'opinion_leader' | 'pro_chef' | 'press_critic'; venueId?: string },
) {
  const id = newId('vip');
  const invite = {
    id,
    sender_id: input.senderId,
    sender_kind: input.senderKind,
    invitee_email: input.inviteeEmail,
    invitee_name: input.inviteeName,
    target_role: input.targetRole,
    invite_token: signToken({ kind: 'vip_invite', invite_id: id }),
    status: 'pending' as const,
    venue_id: input.venueId ?? null,
    created_at: new Date().toISOString(),
  };
  state.vipInvitations.push(invite);
  persistSoon(state);
  return invite;
}

export function acceptVipInvite(state: DbState, token: string, userId: string) {
  const payload = signToken({ kind: 'vip_invite', invite_id: '' }); // placeholder per type
  void payload;
  const decoded = (() => {
    try {
      const [body] = token.split('.');
      return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { kind: string; invite_id: string };
    } catch {
      return null;
    }
  })();
  if (!decoded || decoded.kind !== 'vip_invite') return { ok: false as const, reason: 'invito non valido' };
  const invite = state.vipInvitations.find((i) => i.id === decoded.invite_id);
  if (!invite) return { ok: false as const, reason: 'invito non trovato' };
  if (invite.status === 'accepted') return { ok: false as const, reason: 'invito già accettato' };
  const user = state.users.find((u) => u.id === userId);
  if (!user) return { ok: false as const, reason: 'utente non trovato' };

  invite.status = 'accepted';
  user.role = invite.target_role;
  user.xp_points += xpForAction('evaluation');

  // Se l'invito è stato inviato da un utente, crea/aggiorna il referral edge
  // così il mittente progredisce verso Carismatico del Gusto (§4.1 L4).
  if (invite.sender_kind === 'user') {
    // L'accettazione di un invito nominativo da parte di un VIP/Chef è
    // partecipazione attiva: il referral viene validato con sorgente tracciata.
    const existing = state.referralEdges.find((e) => e.referrer_id === invite.sender_id && e.referred_id === user.id);
    if (!existing) {
      const now = new Date().toISOString();
      state.referralEdges.push({
        id: newId('edge'),
        referrer_id: invite.sender_id,
        referred_id: user.id,
        depth_level: 1,
        invited_role: invite.target_role,
        status: 'validated',
        impact_weight: 1,
        token: signToken({ kind: 'referral', referrer_id: invite.sender_id, referred_id: user.id }),
        created_at: now,
        validated_at: now,
        validation_source: 'vip_invite',
        method: 'manual',
        claim_confirmed_at: null,
        claim_confirmed_by: null,
        converted_at: null,
        attributed_venue_id: null,
        campaign_id: null,
        experiment_variant: null,
      });
    } else {
      existing.invited_role = invite.target_role;
      markReferralValidated(existing, 'vip_invite');
    }
    const sender = state.users.find((u) => u.id === invite.sender_id);
    if (sender) refreshTier(state, sender);
  }
  refreshTier(state, user);
  persistSoon(state);
  return { ok: true as const, invite, user };
}

// ── Valutazione tecnica ───────────────────────────────────────────────────────

export function addEvaluation(
  state: DbState,
  input: { recipeId: string; evaluatorId: string; criteria: { territorial: number; raw_materials: number; technique: number; balance: number; innovation: number }; note: string },
) {
  const evaluator = state.users.find((u) => u.id === input.evaluatorId);
  if (!evaluator) return { ok: false as const, reason: 'valutatore non trovato' };
  if (!['opinion_leader', 'pro_chef', 'press_critic', 'admin'].includes(evaluator.role)) {
    return { ok: false as const, reason: 'solo Opinion Leader, Chef professionisti e stampa accreditata possono valutare' };
  }
  const evaluation = {
    id: newId('ev'),
    recipe_id: input.recipeId,
    evaluator_id: input.evaluatorId,
    criteria: input.criteria,
    weighted_score: weightedTechnicalScore(input.criteria),
    note: input.note,
    created_at: new Date().toISOString(),
  };
  state.evaluations.push(evaluation);
  evaluator.xp_points += xpForAction('evaluation');
  persistSoon(state);
  return { ok: true as const, evaluation };
}

// ── Statistiche globali (barre Fever-style in home) ──────────────────────────

export function globalStats(state: DbState) {
  const validatedEdges = state.referralEdges.filter((e) => e.status === 'validated').length;
  const activeUsers = new Set(state.votes.map((v) => v.user_id)).size;
  const producers = new Set(state.recipes.flatMap((r) => r.ingredients.map((i) => i.producer))).size;
  return {
    votes: state.votes.length,
    ugcVariations: state.ugcVariations.length,
    vouchersIssued: state.vouchers.length,
    vouchersRedeemed: state.vouchers.filter((v) => v.status === 'redeemed').length,
    recipes: state.recipes.length,
    venues: state.venues.length,
    provinces: 5,
    producers,
    validatedReferrals: validatedEdges,
    activeUsers,
    kFactor: kFactor(validatedEdges, activeUsers),
    vipInvites: state.vipInvitations.length,
    evaluations: state.evaluations.length,
    experiences: state.experiences.length,
  };
}

// ── Analytics venue ───────────────────────────────────────────────────────────

export function venueAnalytics(state: DbState, venueId: string) {
  const venueRecipes = state.recipes.filter((r) => r.venue_id === venueId);
  const recipeIds = new Set(venueRecipes.map((r) => r.id));
  const votes = state.votes.filter((v) => recipeIds.has(v.recipe_id)).length;
  const ugcs = state.ugcVariations.filter((u) => recipeIds.has(u.base_recipe_id));
  const adopted = ugcs.filter((u) => u.adopted_by_venue).length;
  const evals = state.evaluations.filter((e) => recipeIds.has(e.recipe_id));
  const surveys = state.surveys;
  const stats = globalStats(state);
  return {
    recipes: venueRecipes.length,
    votes,
    ugcVariations: ugcs.length,
    ugcAdopted: adopted,
    evaluations: evals.length,
    technicalAvg: averageTechnicalScore(evals),
    kFactor: stats.kFactor,
    surveys: surveys.length,
    surveyAnswers: surveys.map((s) => ({ question: s.question, answer: s.answer })),
    visibilityScore: state.venues.find((v) => v.id === venueId)?.visibility_score ?? 0,
    // Badge B2B "Catalizzatore di Community": la struttura è prima per Re-Cook generati
    communityCatalyst: (() => {
      const counts = communityCatalysts(state);
      const max = Math.max(0, ...Object.values(counts));
      return max > 0 && counts[venueId] === max;
    })(),
    ugcToLeader: (() => {
      const counts = communityCatalysts(state);
      const max = Math.max(0, ...Object.values(counts));
      return max > 0 ? max - counts[venueId] : 0;
    })(),
  };
}

// ── Referral hub: grafo tracciato, KPI, classifica, certificati ──────────────

export interface ReferralGraphPayload {
  /** Account del titolare: unico utente con i propri dati completi. */
  user: User;
  stats: ReturnType<typeof computeReferralStats>;
  kpis: ReturnType<typeof referralKpis>;
  progress: ReturnType<typeof tierProgress>;
  hasVote: boolean;
  upline: { referrer: PublicUser | null; edge: ReferralEdge } | null;
  tree: ReturnType<typeof buildReferralTree>;
  edges: Array<ReferralEdge & { referred: PublicUser | null; referrer: PublicUser | null }>;
  vouchers: RewardVoucher[];
  badges: Badge[];
  attribution: ReturnType<typeof attributedRevenue>;
  claims: ReturnType<typeof listClaims>;
  referralCode: string;
  referralLink: string;
  inviteLink: string;
  /** Cosa può fare questo account: admin, strutture gestite, operazioni di sala. */
  access: AccountContext;
}

export function referralGraph(state: DbState, userId: string): ReferralGraphPayload | null {
  const user = state.users.find((u) => u.id === userId);
  if (!user) return null;
  expireVouchers(state);
  const byId = usersById(state);
  const stats = computeReferralStats(user.id, state.referralEdges, byId);
  const hasVote = state.votes.some((v) => v.user_id === user.id);
  const mine = state.referralEdges.filter((e) => e.referrer_id === user.id || e.referred_id === user.id);
  const downlineIds = new Set(state.referralEdges.filter((e) => e.referrer_id === user.id).map((e) => e.referred_id));
  const edges = state.referralEdges
    .filter((e) => mine.includes(e) || (downlineIds.has(e.referrer_id) && e.depth_level === 2))
    .map((e) => ({
      ...e,
      // Privacy: solo la proiezione pubblica degli altri utenti, mai email o device.
      referred: publicUser(byId.get(e.referred_id)),
      referrer: publicUser(byId.get(e.referrer_id)),
    }));

  return {
    user,
    stats,
    kpis: referralKpis(user.id, state.referralEdges),
    progress: tierProgress(stats, hasVote),
    hasVote,
    upline: (() => {
      const up = findUpline(user.id, state.referralEdges, byId);
      return up ? { edge: up.edge, referrer: publicUser(up.referrer) } : null;
    })(),
    tree: buildReferralTree(user.id, state.referralEdges, byId),
    edges,
    vouchers: state.vouchers.filter((v) => v.user_id === user.id),
    badges: state.badges.filter((b) => b.user_id === user.id),
    // MF-04/MF-02: attribuzione personale e claim ricevuti
    attribution: attributedRevenue(state, userId),
    claims: listClaims(state, userId),
    referralCode: user.referral_code,
    referralLink: `/iscriviti?ref=${user.referral_code}`,
    inviteLink: `/invito/${user.referral_code}`,
    access: accountContext(state, user),
  };
}

export interface ReferralLeaderRow {
  user_id: string;
  name: string;
  role: User['role'];
  status_tier: Tier | null;
  referral_code: string;
  directValidated: number;
  depth2Validated: number;
  impactScore: number;
  vipInNetwork: boolean;
}

/**
 * Hall of Fame del referral: ordinata per impatto della rete
 * (10 pt per invito diretto validato, 15 pt per 2° livello, 25 pt per VIP/Chef).
 */
export function referralLeaderboard(state: DbState, limit = 10): ReferralLeaderRow[] {
  const byId = usersById(state);
  const rows = state.users
    .map((u) => {
      const stats = computeReferralStats(u.id, state.referralEdges, byId);
      return {
        user_id: u.id,
        name: u.name,
        role: u.role,
        status_tier: u.status_tier,
        referral_code: u.referral_code,
        directValidated: stats.directValidated,
        depth2Validated: stats.depth2Validated,
        impactScore: stats.directValidated * 10 + stats.depth2Validated * 15 + (stats.vipInNetwork ? 25 : 0),
        vipInNetwork: stats.vipInNetwork,
      };
    })
    .filter((r) => r.directValidated > 0)
    .sort((a, b) => b.impactScore - a.impactScore || b.directValidated - a.directValidated);
  return rows.slice(0, limit);
}

// ── MF-04/MF-10: metriche di attribuzione ────────────────────────────────────

export interface ChannelMetrics {
  channel: AttributionMethod | 'n/d';
  invites: number;
  validated: number;
  bookings: number;
  /** Inviti distinti che hanno generato almeno una prenotazione. */
  convertedInvites: number;
  revenue: number;
  conversionRate: number;
}

export function marketingMetrics(state: DbState) {
  const channels = new Map<string, ChannelMetrics>();
  const bucket = (key: string): ChannelMetrics => {
    const found = channels.get(key);
    if (found) return found;
    const created: ChannelMetrics = {
      channel: key as ChannelMetrics['channel'],
      invites: 0,
      validated: 0,
      bookings: 0,
      convertedInvites: 0,
      revenue: 0,
      conversionRate: 0,
    };
    channels.set(key, created);
    return created;
  };

  for (const e of state.referralEdges) {
    const key = e.method ?? 'n/d';
    const row = bucket(key);
    row.invites += 1;
    if (e.status === 'validated') row.validated += 1;
  }
  const convertedByChannel = new Map<string, Set<string>>();
  for (const b of state.experienceBookings) {
    if (b.status !== 'booked' || !b.referral_edge_id) continue;
    const edge = state.referralEdges.find((e) => e.id === b.referral_edge_id);
    const key = edge?.method ?? 'n/d';
    const row = bucket(key);
    row.bookings += 1;
    row.revenue += b.amount_eur;
    const set = convertedByChannel.get(key) ?? new Set<string>();
    set.add(b.referral_edge_id);
    convertedByChannel.set(key, set);
  }
  const rows = [...channels.values()].map((r) => {
    const converted = convertedByChannel.get(String(r.channel))?.size ?? 0;
    return {
      ...r,
      convertedInvites: converted,
      revenue: Math.round(r.revenue * 100) / 100,
      // Conversione = inviti distinti convertiti / inviti validati (max 100%).
      conversionRate: r.validated > 0 ? Math.round((converted / r.validated) * 1000) / 10 : 0,
    };
  });
  const totalInvites = rows.reduce((a, r) => a + r.invites, 0);
  const totalValidated = rows.reduce((a, r) => a + r.validated, 0);
  const totalBookings = rows.reduce((a, r) => a + r.bookings, 0);
  const totalConverted = rows.reduce((a, r) => a + r.convertedInvites, 0);
  const totalRevenue = Math.round(rows.reduce((a, r) => a + r.revenue, 0) * 100) / 100;
  // MF-10: serie giornaliera (14 giorni) e riepilogo eventi per la dashboard.
  const days: string[] = [];
  for (let i = 13; i >= 0; i -= 1) {
    days.push(new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  }
  const series = days.map((date) => ({
    date,
    invites: state.referralEdges.filter((e) => e.created_at.slice(0, 10) === date).length,
    validated: state.referralEdges.filter((e) => e.validated_at?.slice(0, 10) === date).length,
    bookings: state.experienceBookings.filter(
      (b) => b.status === 'booked' && b.created_at.slice(0, 10) === date,
    ).length,
  }));

  const byType: Record<string, number> = {};
  for (const ev of state.marketingEvents) byType[ev.type] = (byType[ev.type] ?? 0) + 1;
  const recent = [...state.marketingEvents]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 15)
    .map((ev) => ({ type: ev.type, at: ev.at, channel: ev.channel, code: ev.code }));

  const campaigns = listCampaigns(state);
  const campaignTotals = {
    invites: campaigns.reduce((a, c) => a + c.invites, 0),
    validated: campaigns.reduce((a, c) => a + c.validated, 0),
    bookings: campaigns.reduce((a, c) => a + c.bookings, 0),
    revenue: Math.round(campaigns.reduce((a, c) => a + c.revenue, 0) * 100) / 100,
    rewardIssued: campaigns.reduce((a, c) => a + c.rewardIssued, 0),
    budgetEur: Math.round(campaigns.reduce((a, c) => a + c.budgetEur, 0) * 100) / 100,
    budgetUsed: Math.round(campaigns.reduce((a, c) => a + c.budgetUsed, 0) * 100) / 100,
  };

  return {
    channels: rows.sort((a, b) => b.revenue - a.revenue || b.invites - a.invites),
    campaigns,
    campaignTotals,
    series,
    events: { total: state.marketingEvents.length, byType, recent },
    email: {
      total: state.notifications.length,
      queued: state.notifications.filter((n) => n.status === 'queued').length,
      sent: state.notifications.filter((n) => n.status === 'sent').length,
      suppressed: state.notifications.filter((n) => n.status === 'suppressed').length,
      byKind: state.notifications.reduce<Record<string, number>>((acc, n) => {
        acc[n.kind] = (acc[n.kind] ?? 0) + 1;
        return acc;
      }, {}),
    },
    funnel: {
      invites: totalInvites,
      validated: totalValidated,
      converted: totalConverted,
      bookings: totalBookings,
      rewardIssued: state.vouchers.length,
      rewardUsed: state.vouchers.filter((v) => v.status === 'redeemed').length,
    },
    totals: {
      invites: totalInvites,
      validated: totalValidated,
      bookings: totalBookings,
      revenue: totalRevenue,
      validationRate: totalInvites > 0 ? Math.round((totalValidated / totalInvites) * 1000) / 10 : 0,
      convertedInvites: totalConverted,
      conversionRate: totalValidated > 0 ? Math.round((totalConverted / totalValidated) * 1000) / 10 : 0,
      kFactor: totalInvites > 0 && state.users.length > 0 ? Math.round((totalValidated / state.users.length) * 100) / 100 : 0,
    },
  };
}

/** Panoramica di piattaforma: solo admin, nessun dato personale. */
export function adminOverview(state: DbState) {
  const revenue = state.experienceBookings
    .filter((b) => b.status === 'booked')
    .reduce((a, b) => a + b.amount_eur, 0);
  return {
    users: state.users.length,
    voters: state.users.filter((u) => u.status_tier).length,
    venues: state.venues.length,
    activeVenues: state.venueMemberships.length,
    recipes: state.recipes.length,
    votes: state.votes.length,
    campaigns: state.campaigns.length,
    activeCampaigns: state.campaigns.filter((c) => campaignAcceptsInvites(c)).length,
    bookings: state.experienceBookings.filter((b) => b.status === 'booked').length,
    gmv: Math.round(revenue * 100) / 100,
    notificationsQueued: state.notifications.filter((n) => n.status === 'queued').length,
    pendingClaims: state.referralEdges.filter((e) => e.method === 'claim' && !e.claim_confirmed_at).length,
  };
}

/** Attribuzione personale: prenotazioni e fatturato generati dal referrer (MF-04). */
export function attributedRevenue(state: DbState, userId: string) {
  const bookings = state.experienceBookings.filter(
    (b) => b.status === 'booked' && b.attributed_referrer_id === userId,
  );
  const revenue = Math.round(bookings.reduce((a, b) => a + b.amount_eur, 0) * 100) / 100;
  const edges = state.referralEdges.filter((e) => e.referrer_id === userId);
  const validated = edges.filter((e) => e.status === 'validated').length;
  return {
    bookings: bookings.length,
    revenue,
    convertedInvites: edges.filter((e) => e.converted_at).length,
    conversionRate: validated > 0 ? Math.round((bookings.length / validated) * 1000) / 10 : 0,
  };
}

/** Verifica pubblica di un certificato: token firmato + record nel registro badge. */
export function verifyCertificateRecord(state: DbState, token: string) {
  const payload = verifyCertificate(token);
  if (!payload) return { valid: false as const, reason: 'certificato non valido o manomesso' };
  const badge = state.badges.find((b) => b.id === payload.badge_id);
  if (!badge || badge.user_id !== payload.user_id || badge.code !== payload.code) {
    return { valid: false as const, reason: 'certificato non presente nel registro ufficiale' };
  }
  const holder = state.users.find((u) => u.id === badge.user_id) ?? null;
  const stats = holder ? computeReferralStats(holder.id, state.referralEdges, usersById(state)) : null;
  const byId = usersById(state);
  return {
    valid: true as const,
    badge,
    holder,
    stats,
    upline: holder ? findUpline(holder.id, state.referralEdges, byId) : null,
    issuedCount: state.badges.filter((b) => b.user_id === badge.user_id).length,
  };
}

/** Badge B2B "Catalizzatore di Community" (§3.3): struttura con più Re-Cook. */
export function communityCatalysts(state: DbState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of state.venues) {
    const ids = new Set(state.recipes.filter((r) => r.venue_id === v.id).map((r) => r.id));
    counts[v.id] = state.ugcVariations.filter((u) => ids.has(u.base_recipe_id)).length;
  }
  return counts;
}

// ── Sfide di Variazione (§3.2) ───────────────────────────────────────────────

export function challengeStats(state: DbState, challengeId: string) {
  const entries = state.ugcVariations.filter((u) => u.challenge_id === challengeId);
  const ranked = [...entries].sort((a, b) => b.likes - a.likes);
  return {
    participants: entries.length,
    likes: entries.reduce((sum, u) => sum + u.likes, 0),
    leader: ranked[0] ?? null,
    entries,
  };
}

export function listChallenges(state: DbState) {
  return state.variationChallenges
    .map((c) => {
      const recipe = state.recipes.find((r) => r.id === c.recipe_id) ?? null;
      const venue = state.venues.find((v) => v.id === c.venue_id) ?? null;
      const stats = challengeStats(state, c.id);
      const winner = c.winner_ugc_id
        ? state.ugcVariations.find((u) => u.id === c.winner_ugc_id) ?? null
        : null;
      const winnerAuthor = winner ? state.users.find((u) => u.id === winner.author_user_id) ?? null : null;
      return { ...c, recipe, venue, stats: { participants: stats.participants, likes: stats.likes }, winner, winnerAuthor };
    })
    .sort((a, b) => (a.status === b.status ? (a.created_at < b.created_at ? 1 : -1) : a.status === 'open' ? -1 : 1));
}

export function createChallenge(
  state: DbState,
  input: { venueId: string; recipeId: string; title: string; brief: string; deadline: string; actorId: string },
): { ok: boolean; reason?: string; challenge?: VariationChallenge } {
  const venue = state.venues.find((v) => v.id === input.venueId);
  if (!venue) return { ok: false, reason: 'struttura non trovata' };
  const actor = state.users.find((u) => u.id === input.actorId);
  if (!actor) return { ok: false, reason: 'utente non trovato' };
  if (!canManageVenue(state, actor, venue.id)) {
    return { ok: false, reason: 'solo chi gestisce la struttura può lanciare la sfida' };
  }
  const recipe = state.recipes.find((r) => r.id === input.recipeId);
  if (!recipe || recipe.venue_id !== input.venueId) {
    return { ok: false, reason: 'la ricetta non appartiene a questa struttura' };
  }
  if (!input.title.trim() || input.title.trim().length < 5) {
    return { ok: false, reason: 'titolo della sfida troppo corto' };
  }
  if (state.variationChallenges.some((c) => c.recipe_id === input.recipeId && c.status === 'open')) {
    return { ok: false, reason: 'esiste già una sfida aperta su questa ricetta' };
  }
  const challenge: VariationChallenge = {
    id: newId('ch'),
    venue_id: input.venueId,
    recipe_id: input.recipeId,
    title: input.title.trim(),
    brief: input.brief.trim(),
    status: 'open',
    deadline: input.deadline,
    winner_ugc_id: null,
    created_at: new Date().toISOString(),
  };
  state.variationChallenges.push(challenge);
  persistSoon(state);
  return { ok: true, challenge };
}

/**
 * Chiusura della sfida: la struttura sceglie la variante migliore (o vince la
 * più apprezzata). La variante diventa fuori-menu con menzione nominativa
 * dell'autore e l'autore riceve il badge "Migliore Variante".
 */
export function closeChallenge(
  state: DbState,
  challengeId: string,
  winnerUgcId?: string,
) {
  const challenge = state.variationChallenges.find((c) => c.id === challengeId);
  if (!challenge) return { ok: false as const, reason: 'sfida non trovata' };
  if (challenge.status === 'closed') return { ok: false as const, reason: 'sfida già chiusa' };
  const stats = challengeStats(state, challengeId);
  const winner = winnerUgcId
    ? stats.entries.find((u) => u.id === winnerUgcId)
    : stats.leader;
  if (!winner) return { ok: false as const, reason: 'nessuna variante in gara: impossibile premiare' };

  challenge.status = 'closed';
  challenge.winner_ugc_id = winner.id;
  winner.adopted_by_venue = true;

  const recipe = state.recipes.find((r) => r.id === challenge.recipe_id);
  if (recipe && !recipe.fuori_menu.includes(winner.title)) recipe.fuori_menu.push(winner.title);

  const author = state.users.find((u) => u.id === winner.author_user_id);
  const badge = author
    ? issueBadge(state, author.id, 'CHALLENGE_WINNER', 'Migliore Variante', 'impact_distinction', {
        challenge_id: challenge.id,
        ugc_id: winner.id,
        recipe_id: challenge.recipe_id,
      })
    : null;
  if (author) author.xp_points += xpForAction('ugc');

  persistSoon(state);
  return { ok: true as const, challenge, winner, author, badge };
}

// ── Composer ricetta B2B: sottomissione strutturata (§3.1) ──────────────────

export interface RecipeSubmission {
  venueId: string;
  actorId: string;
  title: string;
  story: string;
  mode: 'contest' | 'menu_lab';
  originTown?: string;
  ingredients: Array<{
    name: string;
    producer: string;
    certification: 'DOP' | 'IGP' | 'DOCG' | 'DOC' | 'Slow Food' | 'Locale' | null;
    province: 'PU' | 'AN' | 'MC' | 'FM' | 'AP';
    quantity?: string;
  }>;
  techniques: string[];
  allergens: string[];
}

export function createVenueRecipe(
  state: DbState,
  input: RecipeSubmission,
): { ok: boolean; reason?: string; recipe?: Recipe } {
  const venue = state.venues.find((v) => v.id === input.venueId);
  if (!venue) return { ok: false, reason: 'struttura non trovata' };
  const actor = state.users.find((u) => u.id === input.actorId);
  if (!actor) return { ok: false, reason: 'utente non trovato' };
  if (venue.owner_user_id !== actor.id && actor.role !== 'admin') {
    return { ok: false, reason: 'solo la struttura proprietaria può pubblicare ricette' };
  }
  if (input.title.trim().length < 5) return { ok: false, reason: 'titolo troppo corto (min. 5 caratteri)' };
  const ingredients = input.ingredients
    .map((i) => ({ ...i, name: i.name.trim(), producer: i.producer.trim() }))
    .filter((i) => i.name.length >= 2);
  if (ingredients.length === 0) {
    return { ok: false, reason: 'serve almeno un ingrediente con il produttore mappato' };
  }
  const unmapped = ingredients.find((i) => i.producer.length === 0);
  if (unmapped) return { ok: false, reason: `produttore mancante per «${unmapped.name}»` };

  const recipe: Recipe = {
    id: newId('r'),
    venue_id: venue.id,
    title: input.title.trim(),
    province_origin: venue.province,
    origin_town: (input.originTown ?? venue.town).trim(),
    mode: input.mode,
    story: input.story.trim(),
    ingredients,
    techniques: input.techniques.map((t) => t.trim()).filter(Boolean),
    allergens: input.allergens,
    fuori_menu: [],
  };
  state.recipes.push(recipe);
  venue.visibility_score = Math.min(100, venue.visibility_score + 2);
  persistSoon(state);
  return { ok: true, recipe };
}

// ── Itinerario dinamico dalle ricette votate (§7, categoria 4) ──────────────

export const EXPERIENCE_CATEGORY_LABELS: Record<number, string> = {
  1: 'Cooking class',
  2: 'Tour della filiera',
  3: 'Weekend esperienziale',
  4: 'Itinerario inter-provinciale',
  5: 'Evento dal vivo',
};

export interface ItineraryStop {
  order: number;
  province: string;
  venue: { id: string; name: string; town: string; type: string } | null;
  recipe: { id: string; title: string; province_origin: string; origin_town: string };
  experience: { id: string; title: string; category: number; price_eur: number; booked: number; capacity: number } | null;
}

export function buildItinerary(state: DbState, userId?: string) {
  const userVotes = userId ? state.votes.filter((v) => v.user_id === userId) : [];
  const votedRecipeIds = [...new Set(userVotes.map((v) => v.recipe_id))];

  // Base: ricette votate dall'utente (le più recenti prima). Senza voti si parte
  // dalla vetta della classifica, così l'itinerario è sempre proponibile.
  const baseRecipes = votedRecipeIds.length
    ? votedRecipeIds
        .map((id) => state.recipes.find((r) => r.id === id))
        .filter((r): r is Recipe => Boolean(r))
        .reverse()
    : leaderboard(state).slice(0, 3).map((r) => r.recipe);

  // Un solo stop per provincia, nell'ordine di scoperta delle ricette votate.
  const seenProvinces = new Set<string>();
  const chosen: Recipe[] = [];
  for (const r of baseRecipes) {
    if (seenProvinces.has(r.province_origin)) continue;
    seenProvinces.add(r.province_origin);
    chosen.push(r);
  }

  const stops: ItineraryStop[] = chosen.map((recipe, idx) => {
    const venue = state.venues.find((v) => v.id === recipe.venue_id) ?? null;
    const linked = state.experiences.find(
      (e) => e.linked_recipe_ids.includes(recipe.id) && e.booked < e.capacity,
    ) ?? state.experiences.find((e) => e.linked_recipe_ids.includes(recipe.id)) ?? null;
    return {
      order: idx + 1,
      province: recipe.province_origin,
      venue: venue ? { id: venue.id, name: venue.name, town: venue.town, type: venue.type } : null,
      recipe: {
        id: recipe.id,
        title: recipe.title,
        province_origin: recipe.province_origin,
        origin_town: recipe.origin_town,
      },
      experience: linked
        ? {
            id: linked.id,
            title: linked.title,
            category: linked.category,
            price_eur: linked.price_eur,
            booked: linked.booked,
            capacity: linked.capacity,
          }
        : null,
    };
  });

  return {
    generated_from: votedRecipeIds.length ? 'voted_recipes' : 'leaderboard',
    votedRecipes: votedRecipeIds.length,
    provincesCovered: [...new Set(stops.map((s) => s.province))],
    stops,
    totalPrice: stops.reduce((sum, s) => sum + (s.experience?.price_eur ?? 0), 0),
  };
}

// ── Press kit scaricabile (§6) ───────────────────────────────────────────────

export function pressKitMarkdown(state: DbState, recipeId: string): string | null {
  const recipe = state.recipes.find((r) => r.id === recipeId);
  if (!recipe) return null;
  const venue = state.venues.find((v) => v.id === recipe.venue_id) ?? null;
  const scores = recipeScores(state, recipeId);
  const variations = state.ugcVariations.filter((u) => u.base_recipe_id === recipeId);
  const evaluations = state.evaluations.filter((e) => e.recipe_id === recipeId);

  const lines: string[] = [
    `# Press kit — ${recipe.title}`,
    '',
    `**Origine**: ${recipe.origin_town} (${recipe.province_origin})  `,
    `**Struttura**: ${venue ? `${venue.name} · ${venue.town} (${venue.type})` : 'n/d'}  `,
    `**Modalità**: ${recipe.mode === 'contest' ? 'Concorso' : 'Menu Lab'}  `,
    `**Generato**: ${new Date().toISOString()}`,
    '',
    '## Storia del piatto',
    '',
    recipe.story,
    '',
    '## Filiera e tracciabilità dei produttori',
    '',
    '| Ingrediente | Produttore | Certificazione | Provincia |',
    '| --- | --- | --- | --- |',
    ...recipe.ingredients.map(
      (i) => `| ${i.name}${i.quantity ? ` (${i.quantity})` : ''} | ${i.producer} | ${i.certification ?? '—'} | ${i.province} |`,
    ),
    '',
    '## Tecniche',
    '',
    recipe.techniques.map((t) => `- ${t}`).join('\n'),
    '',
    '## Allergeni',
    '',
    recipe.allergens.length ? recipe.allergens.join(', ') : 'Nessuno dichiarato',
    '',
    '## Dati di engagement',
    '',
    `- Voti giuria popolare: **${scores.votes}**`,
    `- Punteggio medio giuria tecnica: **${scores.technicalAvg || 'n/d'}**`,
    `- Varianti Re-Cook (UGC): **${scores.ugcCount}** (${scores.ugcLikes} apprezzamenti)`,
    `- Endorsement VIP/Chef: **${scores.vipEndorsements}**`,
    `- Punteggio composto: **${scores.composite}**`,
    '',
    '## Varianti della community',
    '',
    variations.length
      ? variations
          .map((u) => {
            const author = state.users.find((x) => x.id === u.author_user_id);
            return `- **${u.title}** — di ${author?.name ?? 'utente'} (${u.likes} like)${u.adopted_by_venue ? ' · adottata fuori-menu' : ''}`;
          })
          .join('\n')
      : 'Nessuna variante pubblicata.',
    '',
    '## Valutazioni tecniche',
    '',
    evaluations.length
      ? evaluations
          .map((e) => {
            const ev = state.users.find((u) => u.id === e.evaluator_id);
            return `- ${ev?.name ?? 'Valutatore'} (${ev?.role.replace('_', ' ') ?? '—'}): **${e.weighted_score}/100** — ${e.note}`;
          })
          .join('\n')
      : 'Nessuna valutazione registrata.',
    '',
    '---',
    '',
    'Marche in Tavola — Concorso Enogastronomico Regionale · dossier generato automaticamente dalla piattaforma.',
  ];
  return lines.join('\n');
}

// ── Accrediti evento: showcooking, giuria popolare, ospiti VIP (§5.2, §7) ───

export const ACCREDITATION_LABELS: Record<AccreditationType, string> = {
  visitor: 'Ingresso prenotato (QR di presenza)',
  showcooking: 'Showcooking con gli chef in gara',
  popular_jury: 'Giuria popolare qualificata',
  vip_guest: 'Ospite VIP / accredito evento',
};

/** Il primo livello di premio (Ambasciatore del Gusto) sblocca lo sconto 20%. */
export function hasPrizeDiscount(user: User): boolean {
  if (!user.status_tier) return false;
  return TIER_ORDER.indexOf(user.status_tier) >= TIER_ORDER.indexOf('taste_ambassador');
}

/** Prezzo potenziale: serve alla UI prima della prenotazione (MF-05). */
export function bookingPrice(user: User, priceEur: number, seats: number) {
  const base = Math.round(priceEur * seats * 100) / 100;
  const discount = hasPrizeDiscount(user) ? Math.round(base * 0.2 * 100) / 100 : 0;
  return { base, discount, amount: Math.round((base - discount) * 100) / 100 };
}

/** MF-05: scadenzario dei premi, valutato in lettura. */
export function expireVouchers(state: DbState): number {
  const now = new Date().toISOString();
  let expired = 0;
  for (const v of state.vouchers) {
    if (v.status === 'issued' && v.expires_at && v.expires_at < now) {
      v.status = 'expired';
      expired += 1;
      logEvent(state, 'voucher_expired', { userId: v.user_id, meta: { voucher_id: v.id, reward_type: v.reward_type } });
    }
  }
  if (expired > 0) persistSoon(state);
  return expired;
}

/**
 * MF-05: un solo beneficio 20%, consumato dal voucher. Chi ha già usato il
 * premio paga il prezzo pieno: niente doppio sconto.
 */
export function resolveBookingBenefit(state: DbState, user: User, exp: TourismExperience, seats: number) {
  expireVouchers(state);
  const base = Math.round(exp.price_eur * seats * 100) / 100;
  const ownsVoucher = state.vouchers.some((v) => v.user_id === user.id);
  if (!hasPrizeDiscount(user) && !ownsVoucher) {
    return { base, discount: 0, amount: base, voucher: null as RewardVoucher | null, reason: 'nessun premio' };
  }
  const now = new Date().toISOString();
  const usable = (v: RewardVoucher) =>
    v.user_id === user.id &&
    v.status === 'issued' &&
    (!v.expires_at || v.expires_at > now) &&
    (v.venue_id === null || v.venue_id === exp.venue_id);

  // MF-07: il premio pagato da una campagna non può superare il budget residuo.
  const campaignPays = (v: RewardVoucher, amount: number) => {
    if (!v.campaign_id) return true;
    const room = campaignRewardRoom(state, v.campaign_id);
    return room.room && Number(room.budgetLeft) >= amount;
  };
  const candidates = [
    ...state.vouchers.filter((v) => v.reward_type === 'discount_20_percent' && usable(v)),
    ...state.vouchers.filter((v) => v.reward_type === 'welcome_10_percent' && usable(v)),
  ];
  // Un solo beneficio: il 20% del livello ha priorità sul 10% di benvenuto.
  let voucher: RewardVoucher | null = null;
  let discount = 0;
  let blockedByCampaign = false;
  for (const candidate of candidates) {
    const value = Math.round(base * (candidate.value_pct / 100) * 100) / 100;
    if (!campaignPays(candidate, value)) {
      blockedByCampaign = true;
      continue;
    }
    voucher = candidate;
    discount = value;
    break;
  }
  return {
    base,
    discount,
    amount: Math.round((base - discount) * 100) / 100,
    voucher,
    reason: voucher
      ? voucher.reward_type === 'welcome_10_percent'
        ? `premio di benvenuto ${voucher.value_pct}% applicato`
        : 'premio 20% applicato'
      : blockedByCampaign
        ? 'budget campagna esaurito: premio non applicato'
        : hasPrizeDiscount(user)
          ? 'premio 20% già utilizzato'
          : 'nessun premio disponibile',
  };
}

/**
 * Tipologia dell'accredito. Ogni prenotazione riceve un QR di presenza; i profili
 * qualificati ottengono la tipologia d'onore sugli eventi dal vivo:
 *  - Community Chef → showcooking
 *  - Carismatico del Gusto → ospite VIP
 *  - Mecenate, opinion leader, chef pro, critico → giuria popolare
 *  - tutti gli altri (votanti, non votanti, ambasciatori) → visitor
 */
export function accreditationTypeFor(user: User, experience?: { category: number }): AccreditationType {
  if (experience && experience.category === 5) {
    if (user.role === 'community_chef') return 'showcooking';
    if (user.role === 'opinion_leader' || user.role === 'pro_chef' || user.role === 'press_critic') {
      return 'popular_jury';
    }
    if (user.status_tier === 'charismatic_taste') return 'vip_guest';
    if (user.status_tier === 'territory_patron') return 'popular_jury';
  }
  return 'visitor';
}

export interface BookingResult {
  ok: boolean;
  reason?: string;
  booking?: ExperienceBooking;
  accreditation?: EventAccreditation;
  eligibility?: AccreditationType;
}

/**
 * Ogni prenotazione emette un accredito con QR community: il QR apre il link di
 * conferma della presenza e porta al proprio account, dove chi non ha pagato
 * online salda alla presenza. Il QR è quindi il lasciapassare di ogni utente,
 * non solo dei profili d'onore.
 */
export function bookExperience(
  state: DbState,
  user: User,
  experienceId: string,
  seats = 1,
  paymentMethod: PaymentMethod = 'onsite',
): BookingResult {
  const exp = state.experiences.find((e) => e.id === experienceId);
  if (!exp) return { ok: false, reason: 'esperienza non trovata' };
  if (exp.booked + seats > exp.capacity) return { ok: false, reason: 'posti esauriti' };
  const existing = state.experienceBookings.find(
    (b) => b.user_id === user.id && b.experience_id === experienceId && b.status === 'booked',
  );
  if (existing) return { ok: false, reason: 'prenotazione già attiva per questa esperienza' };

  // MF-04: la prenotazione si attribuisce al referral validato dell'utente.
  const attribution = state.referralEdges.find(
    (e) => e.referred_id === user.id && e.status === 'validated' && e.depth_level === 1,
  );
  const benefit = resolveBookingBenefit(state, user, exp, seats);

  const booking: ExperienceBooking = {
    id: newId('bk'),
    user_id: user.id,
    experience_id: experienceId,
    seats,
    status: 'booked',
    created_at: new Date().toISOString(),
    referral_edge_id: attribution?.id ?? null,
    attributed_referrer_id: attribution?.referrer_id ?? null,
    amount_eur: benefit.amount,
  };
  state.experienceBookings.push(booking);
  exp.booked += seats;
  user.xp_points += xpForAction('booking');

  // MF-05: il voucher si consuma qui, una sola volta.
  if (benefit.voucher) {
    benefit.voucher.status = 'redeemed';
    benefit.voucher.redeemed_at = booking.created_at;
    benefit.voucher.used_on_booking_id = booking.id;
    logEvent(state, 'voucher_redeemed', {
      userId: user.id,
      meta: { voucher_id: benefit.voucher.id, booking_id: booking.id, amount: benefit.amount },
    });
  }
  if (attribution) {
    if (!attribution.converted_at) attribution.converted_at = booking.created_at;
    logEvent(state, 'booking_attributed', {
      userId: user.id,
      code: referralCodeOf(state, attribution.referrer_id),
      channel: attribution.method,
      meta: { edge_id: attribution.id, booking_id: booking.id, amount: benefit.amount, experience_id: experienceId },
    });
  }
  logEvent(state, 'booking_created', {
    userId: user.id,
    channel: attribution?.method ?? null,
    meta: { booking_id: booking.id, amount: benefit.amount, attributed: Boolean(attribution) },
  });
  queueNotification(state, {
    userId: user.id,
    kind: 'booking_confirmed',
    dedupeKey: `booking_confirmed:${booking.id}`,
    meta: {
      booking_id: booking.id,
      experience: exp.title,
      seats,
      amount: benefit.amount,
      accredited: true,
    },
  });

  // Sempre: la prenotazione emette il QR di presenza.
  const type = accreditationTypeFor(user, exp);
  const price = { base: benefit.base, discount: benefit.discount, amount: benefit.amount };
  const paid = paymentMethod === 'online';
  const now = new Date().toISOString();
  const id = newId('acc');
  const accreditation: EventAccreditation = {
    id,
    user_id: user.id,
    experience_id: exp.id,
    booking_id: booking.id,
    type,
    status: 'issued',
    payment_method: paymentMethod,
    payment_status: paid ? 'paid' : 'due',
    price_eur: price.base,
    discount_eur: price.discount,
    amount_eur: price.amount,
    qr_token: signToken({ kind: 'event_accreditation', accreditation_id: id }),
    created_at: now,
    confirmed_at: null,
    paid_at: paid ? now : null,
  };
  state.accreditations.push(accreditation);

  persistSoon(state);
  return { ok: true, booking, accreditation, eligibility: type };
}

export interface AccreditationView {
  id: string;
  user_id: string;
  experience_id: string;
  type: AccreditationType;
  status: 'issued' | 'confirmed' | 'checked_in';
  payment_method: PaymentMethod;
  payment_status: 'due' | 'paid';
  price_eur: number;
  discount_eur: number;
  amount_eur: number;
  qr_token: string;
  created_at: string;
  confirmed_at: string | null;
  paid_at: string | null;
  experience: TourismExperience | null;
  holder: { id: string; name: string; role: User['role'] } | null;
}

export function listAccreditations(state: DbState, userId: string): AccreditationView[] {
  return state.accreditations
    .filter((a) => a.user_id === userId)
    .map((a) => ({
      ...a,
      experience: state.experiences.find((e) => e.id === a.experience_id) ?? null,
      holder: (() => {
        const u = state.users.find((x) => x.id === a.user_id);
        return u ? { id: u.id, name: u.name, role: u.role } : null;
      })(),
    }))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export function findAccreditationByToken(state: DbState, token: string): AccreditationView | null {
  const payload = verifyToken<{ kind: string; accreditation_id: string } & Record<string, unknown>>(token);
  if (!payload || payload.kind !== 'event_accreditation') return null;
  const acc = state.accreditations.find((a) => a.id === payload.accreditation_id);
  if (!acc) return null;
  const exp = state.experiences.find((e) => e.id === acc.experience_id) ?? null;
  const holder = state.users.find((u) => u.id === acc.user_id) ?? null;
  return {
    ...acc,
    experience: exp,
    holder: holder ? { id: holder.id, name: holder.name, role: holder.role } : null,
  };
}

/**
 * Il QR community apre questo link: qui l'accreditato conferma la presenza.
 * La conferma è idempotente e legata al titolare dell'accredito.
 */
export function confirmAccreditation(state: DbState, token: string, userId: string) {
  const view = findAccreditationByToken(state, token);
  if (!view) return { ok: false as const, reason: 'accredito non valido o QR manomesso' };
  if (view.user_id !== userId) {
    return { ok: false as const, reason: 'questo accredito appartiene a un altro utente' };
  }
  const acc = state.accreditations.find((a) => a.id === view.id)!;
  if (acc.status === 'checked_in') {
    return { ok: true as const, accreditation: view, already: true as const };
  }
  if (acc.status === 'confirmed') {
    return { ok: true as const, accreditation: view, already: true as const };
  }
  acc.status = 'confirmed';
  acc.confirmed_at = new Date().toISOString();
  const user = state.users.find((u) => u.id === userId);
  if (user) user.xp_points += xpForAction('evaluation');
  persistSoon(state);
  return { ok: true as const, accreditation: findAccreditationByToken(state, token)!, already: false as const };
}

/**
 * Pagamento alla presenza: chi non ha saldato online apre dal QR il proprio
 * account e completa qui il pagamento; l'importo resta visibile nel roster.
 */
export function payAccreditation(state: DbState, token: string, userId: string) {
  const view = findAccreditationByToken(state, token);
  if (!view) return { ok: false as const, reason: 'accredito non valido o QR manomesso' };
  if (view.user_id !== userId) {
    return { ok: false as const, reason: 'questo accredito appartiene a un altro utente' };
  }
  const acc = state.accreditations.find((a) => a.id === view.id)!;
  if (acc.payment_status === 'paid') {
    return { ok: true as const, accreditation: view, already: true as const };
  }
  acc.payment_status = 'paid';
  acc.paid_at = new Date().toISOString();
  persistSoon(state);
  return { ok: true as const, accreditation: findAccreditationByToken(state, token)!, already: false as const };
}

/**
 * Check-in allo stand da parte dell'organizzatore: richiede presenza confermata
 * e pagamento registrato (eventualmente incassato sul posto con collectPayment).
 */
export function checkInAccreditation(
  state: DbState,
  accreditationId: string,
  actorId: string,
  opts: { collectPayment?: boolean } = {},
) {
  const acc = state.accreditations.find((a) => a.id === accreditationId);
  if (!acc) return { ok: false as const, reason: 'accredito non trovato' };
  const actor = state.users.find((u) => u.id === actorId);
  const exp = state.experiences.find((e) => e.id === acc.experience_id);
  const venue = exp ? state.venues.find((v) => v.id === exp.venue_id) : null;
  if (!actor || (actor.role !== 'admin' && venue?.owner_user_id !== actor.id)) {
    return { ok: false as const, reason: 'check-in riservato alla struttura organizzatrice' };
  }
  if (acc.status === 'issued') {
    return { ok: false as const, reason: 'presenza non confermata dall’accreditato' };
  }
  if (acc.payment_status === 'due') {
    if (!opts.collectPayment) {
      return { ok: false as const, reason: 'pagamento non registrato: incassa alla presenza prima del check-in' };
    }
    acc.payment_status = 'paid';
    acc.paid_at = new Date().toISOString();
  }
  acc.status = 'checked_in';
  persistSoon(state);
  return { ok: true as const, accreditation: acc };
}

export function eventRoster(state: DbState, experienceId: string) {
  return state.accreditations
    .filter((a) => a.experience_id === experienceId)
    .map((a) => {
      const u = state.users.find((x) => x.id === a.user_id);
      return {
        id: a.id,
        status: a.status,
        type: a.type,
        paymentMethod: a.payment_method,
        paymentStatus: a.payment_status,
        amountEur: a.amount_eur,
        discountEur: a.discount_eur,
        createdAt: a.created_at,
        confirmedAt: a.confirmed_at,
        holder: u ? { id: u.id, name: u.name, role: u.role, tier: u.status_tier } : null,
      };
    });
}
