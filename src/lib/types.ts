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

export type RewardType = 'discount_20_percent' | 'free_overnight_stay';

export interface RewardVoucher {
  id: string;
  user_id: string;
  venue_id: string | null; // null = circuito regionale
  reward_type: RewardType;
  qr_token: string;
  status: 'issued' | 'redeemed' | 'expired';
  issued_at: string;
  redeemed_at: string | null;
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

export interface DbState {
  schema_version: number;
  users: User[];
  venues: Venue[];
  recipes: Recipe[];
  votes: Vote[];
  referralEdges: ReferralEdge[];
  badges: Badge[];
  vouchers: RewardVoucher[];
  ugcVariations: UgcVariation[];
  variationChallenges: VariationChallenge[];
  vipInvitations: VipInvitation[];
  evaluations: TechnicalEvaluation[];
  experiences: TourismExperience[];
  experienceBookings: ExperienceBooking[];
  accreditations: EventAccreditation[];
  pressBookings: PressBooking[];
  surveys: SurveyResponse[];
  flags: FeatureFlag[];
  tableQrs: TableQr[];
  timelineIngredients: TimelineIngredient[];
  counters: Record<string, number>;
}
