// ── Servizi applicativi: operazioni usate dalle API route ────────────────────

import type {
  Badge,
  DbState,
  Recipe,
  ReferralEdge,
  RewardVoucher,
  Tier,
  User,
} from './types';
import {
  averageTechnicalScore,
  canRefer,
  canVote,
  compositeScore,
  computeReferralStats,
  deviceAccountCount,
  evaluateTier,
  kFactor,
  MAX_ACCOUNTS_PER_DEVICE,
  newId,
  newReferralCode,
  signToken,
  TIER_BADGE_CODES,
  TIER_LABELS,
  vouchersForTier,
  weightedTechnicalScore,
  xpForAction,
} from './domain';
import { db, persistSoon } from './store';

export function usersById(state: DbState): Map<string, User> {
  return new Map(state.users.map((u) => [u.id, u]));
}

export function getUser(state: DbState, id: string | null): User | null {
  if (!id) return null;
  return state.users.find((u) => u.id === id) ?? null;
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
  const badge: Badge = {
    id: newId('badge'),
    user_id: userId,
    type,
    code,
    label,
    metadata_json: meta,
    verification_hash: signToken({ kind: 'badge', user_id: userId, code }).slice(0, 24),
    issued_at: new Date().toISOString(),
  };
  state.badges.push(badge);
  return badge;
}

function issueVouchers(state: DbState, user: User, tier: Tier | null): RewardVoucher[] {
  const toIssue = vouchersForTier(tier, state.vouchers, user.id);
  const issued: RewardVoucher[] = [];
  for (const t of toIssue) {
    const v: RewardVoucher = {
      id: newId('vou'),
      user_id: user.id,
      venue_id: t.venue_id,
      reward_type: t.reward_type,
      qr_token: '',
      status: 'issued',
      issued_at: new Date().toISOString(),
      redeemed_at: null,
    };
    v.qr_token = signToken({ kind: 'voucher', voucher_id: v.id });
    state.vouchers.push(v);
    issued.push(v);
  }
  return issued;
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
      pending.status = 'validated';
      pending.impact_weight = pending.depth_level === 1 ? 1 : 0.5;
      referralValidated = true;
      const referrer = state.users.find((u) => u.id === pending.referrer_id);
      if (referrer) referrer.xp_points += xpForAction('referral_validated');
    }
  }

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

export function registerWithReferral(
  state: DbState,
  input: { name: string; email: string; referralCode?: string; deviceId: string },
): { ok: boolean; reason?: string; user?: User; edge?: ReferralEdge } {
  if (state.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) {
    return { ok: false, reason: 'email già registrata' };
  }
  if (deviceAccountCount(state.users, input.deviceId) >= MAX_ACCOUNTS_PER_DEVICE) {
    return { ok: false, reason: 'limite anti-sybil: troppi account da questo dispositivo' };
  }
  const user: User = {
    id: newId('u'),
    name: input.name,
    email: input.email,
    role: 'user',
    referral_code: newReferralCode(),
    xp_points: 0,
    status_tier: null,
    device_id: input.deviceId,
    email_verified: true,
    created_at: new Date().toISOString(),
  };
  state.users.push(user);

  let edge: ReferralEdge | undefined;
  if (input.referralCode) {
    const referrer = state.users.find((u) => u.referral_code === input.referralCode);
    if (referrer && canRefer(referrer.id, user.id).ok) {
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
      };
      state.referralEdges.push(edge);
    }
  }
  persistSoon(state);
  return { ok: true, user, edge };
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
  },
) {
  const author = state.users.find((u) => u.id === input.authorId);
  if (!author) return { ok: false as const, reason: 'autore non trovato' };
  const base = state.recipes.find((r) => r.id === input.baseRecipeId);
  if (!base) return { ok: false as const, reason: 'ricetta base non trovata' };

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
    pending.status = 'validated';
    pending.impact_weight = pending.depth_level === 1 ? 1 : 0.5;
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
    const existing = state.referralEdges.find((e) => e.referrer_id === invite.sender_id && e.referred_id === user.id);
    if (!existing) {
      state.referralEdges.push({
        id: newId('edge'),
        referrer_id: invite.sender_id,
        referred_id: user.id,
        depth_level: 1,
        invited_role: invite.target_role,
        status: 'validated',
        impact_weight: 1,
        token: signToken({ kind: 'referral', referrer_id: invite.sender_id, referred_id: user.id }),
        created_at: new Date().toISOString(),
      });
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
  };
}
