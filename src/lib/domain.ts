// ── Logica di dominio pura (testabile, senza I/O) ──────────────────────────
// Copre: token firmati HMAC, grafo referral a 2 livelli, progressione tier,
// emissione voucher, punteggio composto ristoratore, valutazione tecnica
// ponderata, anti-frode (auto-referral, voto unico, anti-sybil device).

import { createHmac, randomBytes } from 'node:crypto';
import type {
  ReferralEdge,
  RewardVoucher,
  TechnicalEvaluation,
  Tier,
  User,
  Vote,
} from './types';
import { TIER_ORDER } from './labels';

export { TIER_LABELS, TIER_BADGE_CODES, TIER_ORDER } from './labels';

export const SECRET = process.env.PLATFORM_SECRET ?? 'marche-in-tavola-demo-secret';

// ── Token firmati (referral_token, QR voucher, inviti VIP) ──────────────────

export function signToken(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken<T extends Record<string, unknown> = Record<string, unknown>>(
  token: string,
): T | null {
  try {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = createHmac('sha256', SECRET).update(body).digest('base64url');
    if (sig !== expected) return null;
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`;
}

// Alfabeto Crockford Base32: niente I, L, O, U → codici dettabili al telefono.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const REFERRAL_CODE_LENGTH = 8;

/** Normalizza un codice digitato: maiuscole, senza separatori, caratteri ambigui risolti. */
export function normalizeReferralCode(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function newReferralCode(existing: string[] = []): string {
  const taken = new Set(existing.map((c) => normalizeReferralCode(c)));
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const bytes = randomBytes(REFERRAL_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < REFERRAL_CODE_LENGTH; i += 1) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!taken.has(normalizeReferralCode(code))) return code;
  }
  throw new Error('impossibile generare un codice referral univoco');
}

/** MF-07: codice dedicato di campagna (stesso alfabeto, 8 caratteri, unico). */
export function newCampaignCode(existing: string[] = []): string {
  const taken = new Set(existing.map((c) => normalizeReferralCode(c)));
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const bytes = randomBytes(REFERRAL_CODE_LENGTH);
    let code = '';
    for (let i = 0; i < REFERRAL_CODE_LENGTH; i += 1) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!taken.has(normalizeReferralCode(code))) return code;
  }
  throw new Error('impossibile generare un codice campagna univoco');
}

/** Nome abbreviato per la conferma “Invitato da …” (privacy: niente cognome pieno). */
export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

/** Finestra di claim dopo l'iscrizione (MF-02). */
export const CLAIM_WINDOW_DAYS = 14;
/** Scadenze dei premi (MF-05). */
export const VOUCHER_TTL_DAYS: Record<string, number> = {
  discount_20_percent: 90,
  welcome_10_percent: 60,
  free_overnight_stay: 180,
};

/** MF-03: PIN giornaliero per l'attribuzione staff-assisted in struttura. */
export function dailyPin(venueId: string, date: Date = new Date()): string {
  const day = date.toISOString().slice(0, 10);
  return createHmac('sha256', SECRET).update(`pin:${venueId}:${day}`).digest('hex').slice(0, 6).toUpperCase();
}

export function addDays(date: Date, days: number): string {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

// ── Grafo referral ────────────────────────────────────────────────────────────

export interface ReferralStats {
  directValidated: number; // amici di 1° livello validati
  depth2Validated: number; // amici di 2° livello validati (amici degli amici)
  vipInNetwork: boolean; // opinion leader / chef / critico tra invitati diretti o indiretti
  vipUserId: string | null;
  totalValidated: number;
}

const VIP_ROLES = new Set(['opinion_leader', 'pro_chef', 'press_critic']);

export function computeReferralStats(
  userId: string,
  edges: ReferralEdge[],
  usersById: Map<string, User>,
): ReferralStats {
  const direct = edges.filter((e) => e.referrer_id === userId && e.status === 'validated');
  const directIds = new Set(direct.map((e) => e.referred_id));
  const depth2 = edges.filter(
    (e) => directIds.has(e.referrer_id) && e.referred_id !== userId && e.status === 'validated',
  );
  let vipUserId: string | null = null;
  for (const e of [...direct, ...depth2]) {
    const u = usersById.get(e.referred_id);
    if (u && (VIP_ROLES.has(u.role) || (e.invited_role && VIP_ROLES.has(e.invited_role)))) {
      vipUserId = u.id;
      break;
    }
  }
  return {
    directValidated: direct.length,
    depth2Validated: depth2.length,
    vipInNetwork: vipUserId !== null,
    vipUserId,
    totalValidated: direct.length + depth2.length,
  };
}

/**
 * Progressione a soglie (§4.1):
 *  L1 Votante Attivo        → 1 voto validato
 *  L2 Ambasciatore del Gusto → 5 amici validati (diretti)
 *  L3 Mecenate del Territorio→ 10 amici validati (diretti)
 *  L4 Carismatico del Gusto  → ≥3 amici di 2° livello OPPURE VIP/Chef nella rete
 */
export function evaluateTier(
  stats: ReferralStats,
  hasValidatedVote: boolean,
): Tier | null {
  if (stats.vipInNetwork || stats.depth2Validated >= 3) {
    if (stats.directValidated >= 1 || hasValidatedVote) return 'charismatic_taste';
  }
  if (stats.directValidated >= 10) return 'territory_patron';
  if (stats.directValidated >= 5) return 'taste_ambassador';
  if (hasValidatedVote) return 'active_voter';
  return null;
}



// ── Anti-frode ────────────────────────────────────────────────────────────────

export function canRefer(referrerId: string, referredId: string): { ok: boolean; reason?: string } {
  if (referrerId === referredId) return { ok: false, reason: 'auto-referral non consentito' };
  return { ok: true };
}

export function deviceAccountCount(users: User[], deviceId: string): number {
  return users.filter((u) => u.device_id === deviceId).length;
}

export const MAX_ACCOUNTS_PER_DEVICE = 3;

export function canVote(votes: Vote[], userId: string, recipeId: string): { ok: boolean; reason?: string } {
  if (votes.some((v) => v.user_id === userId && v.recipe_id === recipeId)) {
    return { ok: false, reason: 'voto già espresso per questa ricetta' };
  }
  return { ok: true };
}

// ── Voucher ───────────────────────────────────────────────────────────────────

/** Voucher emessi per il raggiungimento di un tier (idempotente per tipo). */
export function vouchersForTier(
  tier: Tier | null,
  existing: RewardVoucher[],
  userId: string,
): Array<{ reward_type: RewardVoucher['reward_type']; venue_id: string | null }> {
  const out: Array<{ reward_type: RewardVoucher['reward_type']; venue_id: string | null }> = [];
  const has = (t: RewardVoucher['reward_type']) => existing.some((v) => v.user_id === userId && v.reward_type === t);
  if (tier && TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf('taste_ambassador') && !has('discount_20_percent')) {
    out.push({ reward_type: 'discount_20_percent', venue_id: null });
  }
  if (tier && TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf('territory_patron') && !has('free_overnight_stay')) {
    out.push({ reward_type: 'free_overnight_stay', venue_id: null });
  }
  return out;
}

/**
 * Riscatto atomico e non duplicabile: il voucher passa da issued → redeemed
 * in un'unica operazione; un secondo riscatto fallisce.
 */
export function redeemVoucher(
  vouchers: RewardVoucher[],
  qrToken: string,
  venueId: string,
): { ok: boolean; voucher?: RewardVoucher; reason?: string } {
  const payload = verifyToken<{ kind: string; voucher_id: string }>(qrToken);
  if (!payload || payload.kind !== 'voucher') return { ok: false, reason: 'QR non valido o manomesso' };
  const v = vouchers.find((x) => x.id === payload.voucher_id);
  if (!v) return { ok: false, reason: 'voucher non trovato' };
  if (v.status === 'redeemed') return { ok: false, reason: 'voucher già riscattato (uso duplicato bloccato)' };
  if (v.status === 'expired') return { ok: false, reason: 'voucher scaduto' };
  if (v.expires_at && v.expires_at < new Date().toISOString()) {
    v.status = 'expired';
    return { ok: false, reason: 'voucher scaduto' };
  }
  // Il voucher di circuito (venue_id null) è riscattabile in qualsiasi struttura aderente;
  // quello legato a una venue specifica solo in quella.
  if (v.venue_id !== null && v.venue_id !== venueId) {
    return { ok: false, reason: 'voucher valido solo presso la struttura emittente' };
  }
  v.status = 'redeemed';
  v.redeemed_at = new Date().toISOString();
  return { ok: true, voucher: v };
}

// ── Punteggio composto del ristoratore (§3.3) ─────────────────────────────────
// votes*1 + varianti UGC*5 + endorsement VIP*10 + punteggio tecnico medio*0.5

export interface CompositeInput {
  votes: number;
  ugcVariations: number;
  ugcLikes: number;
  vipEndorsements: number;
  technicalAvg: number; // 0-100, 0 se nessuna valutazione
}

export function compositeScore(i: CompositeInput): number {
  return Math.round(
    i.votes * 1 + i.ugcVariations * 5 + i.ugcLikes * 0.5 + i.vipEndorsements * 10 + i.technicalAvg * 0.5,
  );
}

// ── Valutazione tecnica ponderata (§6) ────────────────────────────────────────
// Pesi: aderenza territoriale 25%, materie prime 25%, tecnica 20%, equilibrio 15%, innovazione 15%

export const TECHNICAL_WEIGHTS = {
  territorial: 0.25,
  raw_materials: 0.25,
  technique: 0.2,
  balance: 0.15,
  innovation: 0.15,
} as const;

export function weightedTechnicalScore(c: TechnicalEvaluation['criteria']): number {
  return Math.round(
    c.territorial * TECHNICAL_WEIGHTS.territorial +
      c.raw_materials * TECHNICAL_WEIGHTS.raw_materials +
      c.technique * TECHNICAL_WEIGHTS.technique +
      c.balance * TECHNICAL_WEIGHTS.balance +
      c.innovation * TECHNICAL_WEIGHTS.innovation,
  );
}

export function averageTechnicalScore(evals: TechnicalEvaluation[]): number {
  if (evals.length === 0) return 0;
  return Math.round(evals.reduce((s, e) => s + e.weighted_score, 0) / evals.length);
}

// ── XP ────────────────────────────────────────────────────────────────────────

export function xpForAction(action: 'vote' | 'referral_validated' | 'ugc' | 'evaluation' | 'booking'): number {
  switch (action) {
    case 'vote': return 10;
    case 'referral_validated': return 25;
    case 'ugc': return 50;
    case 'evaluation': return 40;
    case 'booking': return 15;
  }
}

// ── K-factor virale ───────────────────────────────────────────────────────────

export function kFactor(validatedReferrals: number, activeUsers: number): number {
  if (activeUsers === 0) return 0;
  return Math.round((validatedReferrals / activeUsers) * 100) / 100;
}

// ── Tracciabilità del grafo: albero, uplink, KPI, certificati ────────────────

export interface ReferralTreeNode {
  edgeId: string;
  user_id: string;
  name: string;
  role: User['role'];
  depth: 1 | 2;
  status: 'pending' | 'validated';
  invited_role: User['role'] | null;
  impact_weight: number;
  created_at: string;
  validated_at: string | null;
  validation_source: 'vote' | 'ugc' | 'vip_invite' | null;
  children: ReferralTreeNode[];
}

function nodeFromEdge(
  edge: ReferralEdge,
  usersById: Map<string, User>,
): ReferralTreeNode {
  const u = usersById.get(edge.referred_id);
  return {
    edgeId: edge.id,
    user_id: edge.referred_id,
    name: u?.name ?? 'Utente',
    role: u?.role ?? 'user',
    depth: edge.depth_level,
    status: edge.status,
    invited_role: edge.invited_role,
    impact_weight: edge.impact_weight,
    created_at: edge.created_at,
    validated_at: edge.validated_at,
    validation_source: edge.validation_source,
    children: [],
  };
}

/** Albero di propagazione dell'utente: invitati di 1° livello con i loro 2° livello. */
export function buildReferralTree(
  userId: string,
  edges: ReferralEdge[],
  usersById: Map<string, User>,
): ReferralTreeNode[] {
  const level1 = edges
    .filter((e) => e.referrer_id === userId)
    .map((e) => nodeFromEdge(e, usersById))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  for (const node of level1) {
    node.children = edges
      .filter((e) => e.referrer_id === node.user_id)
      .map((e) => nodeFromEdge(e, usersById))
      .filter((child) => child.user_id !== userId)
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  }
  return level1;
}

/** Chi ha invitato questo utente (catena di attribuzione a monte). */
export function findUpline(
  userId: string,
  edges: ReferralEdge[],
  usersById: Map<string, User>,
): { edge: ReferralEdge; referrer: User | null } | null {
  const edge = edges.find((e) => e.referred_id === userId);
  if (!edge) return null;
  return { edge, referrer: usersById.get(edge.referrer_id) ?? null };
}

export interface ReferralKpis {
  invitesSent: number;
  invitesValidated: number;
  invitesPending: number;
  conversionRate: number; // 0–1
  impactWeight: number; // Σ impact_weight della rete
  depth2Validated: number;
  xpFromReferral: number;
}

export function referralKpis(userId: string, edges: ReferralEdge[]): ReferralKpis {
  const mine = edges.filter((e) => e.referrer_id === userId);
  const validated = mine.filter((e) => e.status === 'validated');
  const validatedIds = new Set(validated.map((e) => e.referred_id));
  const cascade = edges.filter(
    (e) => e.depth_level === 2 && validatedIds.has(e.referrer_id) && e.status === 'validated',
  );
  const sent = mine.length;
  return {
    invitesSent: sent,
    invitesValidated: validated.length,
    invitesPending: sent - validated.length,
    conversionRate: sent === 0 ? 0 : validated.length / sent,
    // Impatto = inviti diretti validati (peso 1) + propagazione di 2° livello (peso 0,5)
    impactWeight: Number(
      [...validated, ...cascade].reduce((sum, e) => sum + e.impact_weight, 0).toFixed(2),
    ),
    depth2Validated: cascade.length,
    xpFromReferral: validated.length * 40,
  };
}

/** Certificato verificabile: il token contiene badge, titolare e codice (§4.2). */
export interface CertificatePayload {
  badge_id: string;
  user_id: string;
  code: string;
  kind: string;
}

export function verifyCertificate(token: string): CertificatePayload | null {
  const payload = verifyToken<CertificatePayload & Record<string, unknown>>(token);
  if (!payload || payload.kind !== 'verifiable_certificate') return null;
  if (!payload.badge_id || !payload.user_id || !payload.code) return null;
  return payload;
}

/** Avanzamento verso i 4 traguardi (§4.1), usato dal tracker e dal referral hub. */
export interface TierProgress {
  tier: Tier;
  label: string;
  current: number;
  target: number;
  unit: string;
  unlocked: boolean;
  hint: string;
}

export function tierProgress(stats: ReferralStats, hasVote: boolean): TierProgress[] {
  return [
    {
      tier: 'active_voter',
      label: 'Votante Attivo',
      current: hasVote ? 1 : 0,
      target: 1,
      unit: 'voto validato',
      unlocked: hasVote,
      hint: 'Medaglia digitale di partecipazione e link referral personale',
    },
    {
      tier: 'taste_ambassador',
      label: 'Ambasciatore del Gusto',
      current: Math.min(stats.directValidated, 5),
      target: 5,
      unit: 'amici validati',
      unlocked: stats.directValidated >= 5,
      hint: 'Voucher sconto 20% (QR monouso)',
    },
    {
      tier: 'territory_patron',
      label: 'Mecenate del Territorio',
      current: Math.min(stats.directValidated, 10),
      target: 10,
      unit: 'amici validati',
      unlocked: stats.directValidated >= 10,
      hint: 'Voucher pernottamento gratuito (1 notte x 2)',
    },
    {
      tier: 'charismatic_taste',
      label: 'Carismatico del Gusto',
      current: Math.min(stats.depth2Validated + (stats.vipInNetwork ? 3 : 0), 3),
      target: 3,
      unit: 'impatto qualitativo',
      unlocked: stats.depth2Validated >= 3 || stats.vipInNetwork,
      hint: '3 referral di 2° livello oppure 1 Opinion Leader / Chef pro / critico in rete',
    },
  ];
}
