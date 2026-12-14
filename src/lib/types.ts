// ── Tipi di dominio — Piattaforma Multi-Sided MarTech Enogastronomia Marche ──
// Riferimento: system_instruction §10.2 (Entità Principali del Dominio)

export type Role =
  | 'user'
  | 'community_chef'
  | 'opinion_leader'
  | 'pro_chef'
  | 'press_critic'
  | 'restaurateur'
  | 'hotel_partner'
  | 'admin';

export type Tier =
  | 'active_voter' // Livello 1 — Votante Attivo
  | 'taste_ambassador' // Livello 2 — Ambasciatore del Gusto
  | 'territory_patron' // Livello 3 — Mecenate del Territorio
  | 'charismatic_taste'; // Livello 4 — Carismatico del Gusto

export type Province = 'PU' | 'AN' | 'MC' | 'FM' | 'AP';

export const PROVINCE_NAMES: Record<Province, string> = {
  PU: 'Pesaro-Urbino',
  AN: 'Ancona',
  MC: 'Macerata',
  FM: 'Fermo',
  AP: 'Ascoli Piceno',
};

export type Certification = 'DOP' | 'IGP' | 'DOCG' | 'DOC' | 'Slow Food' | 'Locale' | null;

export interface Ingredient {
  name: string;
  producer: string;
  certification: Certification;
  province: Province;
  quantity?: string;
}

export interface TimelineIngredient {
  id: string;
  name: string;
  producer: string;
  certification: Certification;
  province: Province;
  periodStart: number; // anno di prima diffusione documentata
  periodEnd: number; // anno di fine diffusione (2025 = ancora presente)
  rarity: 1 | 2 | 3; // 1 = comune, 2 = stagionale, 3 = presidio raro → tile più grande nel mosaico
  note: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  referral_code: string;
  xp_points: number;
  status_tier: Tier | null;
  device_id: string;
  email_verified: boolean;
  created_at: string;
}

export interface Venue {
  id: string;
  owner_user_id: string;
  name: string;
  type: 'restaurant' | 'hotel' | 'agriturismo';
  province: Province;
  town: string;
  visibility_score: number;
  description: string;
}

export type RecipeMode = 'contest' | 'menu_lab';

export interface Recipe {
  id: string;
  venue_id: string;
  title: string;
  province_origin: Province;
  origin_town: string;
  mode: RecipeMode;
  story: string;
  ingredients: Ingredient[];
  techniques: string[];
  allergens: string[];
  fuori_menu: string[]; // titoli delle varianti UGC adottate come fuori-menu
}

export interface Vote {
  id: string;
  user_id: string;
  recipe_id: string;
  device_id: string;
  created_at: string;
}

export type ReferralValidationSource = 'vote' | 'ugc' | 'vip_invite';

/** Come è nata l'attribuzione: link, codice digitato, claim post-iscrizione, staff in struttura. */
export type AttributionMethod = 'link' | 'manual' | 'claim' | 'staff';

/**
 * MF-07: campagna di acquisizione con codice dedicato, budget sconti e cap premi.
 * Tipologie: spettacolo, festival, evento ancillare, esperienza cantine, hotel partner.
 */
export type CampaignKind = 'show' | 'festival' | 'ancillary_event' | 'winery' | 'hotel_partner';

/**
 * MF-12: sperimentazione A/B sulle campagne. L'assegnazione è stabile: lo stesso
 * visitatore (device o account) finisce sempre nella stessa variante finché
 * l'esperimento resta in corso.
 */
export type ExperimentVariant = 'A' | 'B';

export type CampaignExperimentStatus = 'running' | 'paused' | 'ended';

/** Metrica dichiarata prima di avviare l'esperimento: guida il verdetto. */
export type CampaignExperimentMetric = 'conversion_rate' | 'revenue' | 'reward_redemption';

export interface CampaignExperimentVariant {
  key: ExperimentVariant;
  /** Nome leggibile della variante (es. "Controllo", "Invito diretto"). */
  label: string;
  /** Copy mostrata all'invitato sulla landing della campagna. */
  headline: string;
  /** Sconto del premio di benvenuto erogato a chi arriva in questa variante. */
  welcome_pct: number;
}

export interface CampaignExperiment {
  id: string;
  status: CampaignExperimentStatus;
  /** Percentuale di traffico assegnata alla variante B (5..95). */
  split_b_pct: number;
  primary_metric: CampaignExperimentMetric;
  /** Campione per variante necessario prima di dichiarare un vincitore. */
  sample_goal: number;
  variants: { A: CampaignExperimentVariant; B: CampaignExperimentVariant };
  started_at: string;
  updated_at: string;
  ended_at: string | null;
  winner: ExperimentVariant | null;
}

export interface Campaign {
  id: string;
  /** Codice dedicato (stesso alfabeto dei codici invito, normalizzato). */
  code: string;
  name: string;
  kind: CampaignKind;
  /** Chi riceve l'attribuzione degli inviti (ambassador, struttura, chef). */
  referrer_user_id: string;
  venue_id: string | null;
  starts_at: string;
  ends_at: string;
  /** Budget in euro di sconti erogabili dalla campagna. */
  budget_eur: number;
  /** Numero massimo di premi emessi dalla campagna. */
  reward_cap: number;
  status: 'active' | 'paused';
  created_at: string;
  /** MF-12: esperimento A/B attivo o concluso sulla campagna (null se assente). */
  experiment: CampaignExperiment | null;
}

export interface ReferralEdge {
  id: string;
  referrer_id: string;
  referred_id: string;
  depth_level: 1 | 2;
  invited_role: Role | null;
  status: 'pending' | 'validated';
  impact_weight: number;
  token: string; // referral_token firmato HMAC (audit trail)
  created_at: string;
  /** Audit trail: quando e come l'invito è stato validato (§4.3). */
  validated_at: string | null;
  validation_source: ReferralValidationSource | null;
  /** MF-01/MF-02: metodo di attribuzione e conferma del claim da parte del referrer. */
  method: AttributionMethod | null;
  claim_confirmed_at: string | null;
  claim_confirmed_by: string | null;
  /** MF-04: prima prenotazione attribuita a questo edge. */
  converted_at: string | null;
  /** MF-03: struttura in cui è avvenuta l'attribuzione in presenza. */
  attributed_venue_id: string | null;
  /** MF-07: campagna di acquisizione che ha portato l'invito. */
  campaign_id: string | null;
  /** MF-12: variante A/B dell'esperimento di campagna assegnata all'invitato. */
  experiment_variant: ExperimentVariant | null;
}

/** MF-admin: appartenenza di un account a una struttura (owner, manager, staff). */
export type VenueMemberRole = 'owner' | 'manager' | 'staff';

export interface VenueMembership {
  id: string;
  user_id: string;
  venue_id: string;
  role: VenueMemberRole;
  granted_at: string;
}

/** Sfida di Variazione lanciata da una struttura su una propria ricetta (§3.2). */
export interface VariationChallenge {
  id: string;
  venue_id: string;
  recipe_id: string;
  title: string;
  brief: string;
  status: 'open' | 'closed';
  deadline: string;
  winner_ugc_id: string | null;
  created_at: string;
}

/** Prenotazione di un'esperienza: è il presupposto dell'accredito evento. */
export interface ExperienceBooking {
  id: string;
  user_id: string;
  experience_id: string;
  seats: number;
  status: 'booked' | 'cancelled';
  created_at: string;
  /** MF-04: attribuzione della prenotazione al referral che ha portato l'utente. */
  referral_edge_id: string | null;
  attributed_referrer_id: string | null;
  amount_eur: number;
}

export type AccreditationType = 'visitor' | 'showcooking' | 'popular_jury' | 'vip_guest';

export type PaymentMethod = 'online' | 'onsite';

/**
 * Accredito evento (showcooking, giuria popolare, ospite VIP): nasce dalla
 * prenotazione e il QR community apre il link di conferma della presenza.
 */
export interface EventAccreditation {
  id: string;
  user_id: string;
  experience_id: string;
  booking_id: string;
  type: AccreditationType;
  status: 'issued' | 'confirmed' | 'checked_in';
  /** Chi paga online salda subito; chi non paga online salda alla presenza dal QR. */
  payment_method: PaymentMethod;
  payment_status: 'due' | 'paid';
  price_eur: number;
  discount_eur: number;
  amount_eur: number;
  qr_token: string;
  created_at: string;
  confirmed_at: string | null;
  paid_at: string | null;
}

export type BadgeType = 'badge' | 'impact_distinction' | 'verifiable_certificate';

export interface Badge {
  id: string;
  user_id: string;
  type: BadgeType;
  code: string; // es. VOTANTE_ATTIVO, AMBASCIATORE_GUSTO, TALENT_SCOUT, EFFETTO_DOMINO, PASSAPORTO_5_PROVINCE, COMMUNITY_CHEF
  label: string;
  metadata_json: Record<string, unknown>;
  verification_hash: string;
  issued_at: string;
}

export type RewardType = 'discount_20_percent' | 'free_overnight_stay' | 'welcome_10_percent';

export interface RewardVoucher {
  id: string;
  user_id: string;
  venue_id: string | null; // null = circuito regionale
  reward_type: RewardType;
  qr_token: string;
  status: 'issued' | 'redeemed' | 'expired';
  issued_at: string;
  redeemed_at: string | null;
  /** MF-05: scadenza del premio e tracciamento del consumo al checkout. */
  expires_at: string | null;
  used_on_booking_id: string | null;
  value_pct: number;
  /** MF-07: campagna che ha finanziato il premio (null = circuito organico). */
  campaign_id: string | null;
  /** MF-12: variante A/B che ha determinato il valore del premio. */
  experiment_variant: ExperimentVariant | null;
}

export interface UgcVariation {
  id: string;
  base_recipe_id: string;
  author_user_id: string;
  title: string;
  modified_ingredients: Ingredient[];
  modified_techniques: string[];
  tasting_notes: string;
  media_urls: string[];
  adopted_by_venue: boolean;
  /** Sfida di Variazione a cui la variante partecipa (null = libera). */
  challenge_id: string | null;
  likes: number;
  created_at: string;
}

export interface VipInvitation {
  id: string;
  sender_id: string;
  sender_kind: 'venue' | 'user';
  invitee_email: string;
  invitee_name: string;
  target_role: 'opinion_leader' | 'pro_chef' | 'press_critic';
  invite_token: string;
  status: 'pending' | 'accepted';
  venue_id: string | null;
  created_at: string;
}

export interface TechnicalEvaluation {
  id: string;
  recipe_id: string;
  evaluator_id: string;
  criteria: {
    territorial: number; // 0-100
    raw_materials: number;
    technique: number;
    balance: number;
    innovation: number;
  };
  weighted_score: number;
  note: string;
  created_at: string;
}

export type ExperienceCategory = 1 | 2 | 3 | 4 | 5;

export interface TourismExperience {
  id: string;
  venue_id: string;
  title: string;
  category: ExperienceCategory;
  linked_recipe_ids: string[];
  price_eur: number;
  description: string;
  capacity: number;
  booked: number;
}

export interface PressBooking {
  id: string;
  user_id: string;
  venue_id: string;
  date: string;
  status: 'requested' | 'confirmed';
  created_at: string;
}

export interface SurveyResponse {
  id: string;
  user_id: string;
  context: 'post_vote' | 'post_booking';
  question: string;
  answer: string;
  created_at: string;
}

export interface FeatureFlag {
  key: string;
  enabled: boolean;
  variant: string;
  description: string;
}

export interface TableQr {
  id: string;
  venue_id: string;
  recipe_id: string;
  label: string; // es. "Tavolo 12" / "Camera 204"
  token: string;
  created_at: string;
}

/** MF-10: eventi di funnel per la dashboard marketing. */
export interface MarketingEvent {
  id: string;
  type:
    | 'register_with_code'
    | 'code_invalid'
    | 'claim_submitted'
    | 'claim_confirmed'
    | 'referral_validated'
    | 'voucher_issued'
    | 'voucher_redeemed'
    | 'voucher_expired'
    | 'booking_created'
    | 'booking_attributed'
    | 'campaign_created'
    | 'campaign_updated'
    | 'campaign_cap_reached'
    | 'campaign_budget_exhausted'
    | 'experiment_started'
    | 'experiment_exposed'
    | 'experiment_updated'
    | 'experiment_concluded'
    | 'email_queued'
    | 'email_sent'
    | 'email_suppressed';
  user_id: string | null;
  code: string | null;
  channel: AttributionMethod | null;
  at: string;
  meta: Record<string, unknown>;
}

/** MF-09: comunicazioni transazionali (outbox email) e preferenze di notifica. */
export type NotificationCategory = 'referral' | 'rewards' | 'bookings' | 'campaigns';

export type NotificationKind =
  | 'claim_received'
  | 'claim_confirmed'
  | 'referral_validated'
  | 'welcome_reward'
  | 'voucher_expiring'
  | 'voucher_used'
  | 'booking_confirmed'
  | 'campaign_budget_alert';

export interface Notification {
  id: string;
  user_id: string;
  kind: NotificationKind;
  category: NotificationCategory;
  subject: string;
  body: string;
  /** Destinatario: in produzione l'indirizzo reale, qui quello dell'account. */
  email: string;
  status: 'queued' | 'sent' | 'suppressed';
  created_at: string;
  scheduled_at: string;
  sent_at: string | null;
  read_at: string | null;
  /** Chiave di idempotenza: una sola email per evento. */
  dedupe_key: string;
  meta: Record<string, unknown>;
}

export interface NotificationSettings {
  user_id: string;
  email_enabled: boolean;
  categories: Record<NotificationCategory, boolean>;
}

export interface DbState {
  schema_version: number;
  users: User[];
  venues: Venue[];
  venueMemberships: VenueMembership[];
  recipes: Recipe[];
  votes: Vote[];
  referralEdges: ReferralEdge[];
  campaigns: Campaign[];
  badges: Badge[];
  vouchers: RewardVoucher[];
  ugcVariations: UgcVariation[];
  variationChallenges: VariationChallenge[];
  vipInvitations: VipInvitation[];
  evaluations: TechnicalEvaluation[];
  experiences: TourismExperience[];
  experienceBookings: ExperienceBooking[];
  accreditations: EventAccreditation[];
  marketingEvents: MarketingEvent[];
  notifications: Notification[];
  notificationSettings: NotificationSettings[];
  pressBookings: PressBooking[];
  surveys: SurveyResponse[];
  flags: FeatureFlag[];
  tableQrs: TableQr[];
  timelineIngredients: TimelineIngredient[];
  counters: Record<string, number>;
}
