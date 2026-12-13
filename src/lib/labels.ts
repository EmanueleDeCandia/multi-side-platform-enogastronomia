// ── Costanti pure client-safe (nessuna dipendenza Node) ────────────────────

import type { Tier } from './types';

export const TIER_ORDER: Tier[] = [
  'active_voter',
  'taste_ambassador',
  'territory_patron',
  'charismatic_taste',
];

export const TIER_LABELS: Record<Tier, string> = {
  active_voter: 'Votante Attivo',
  taste_ambassador: 'Ambasciatore del Gusto',
  territory_patron: 'Mecenate del Territorio',
  charismatic_taste: 'Carismatico del Gusto',
};

export const TIER_BADGE_CODES: Record<Tier, string> = {
  active_voter: 'VOTANTE_ATTIVO',
  taste_ambassador: 'AMBASCIATORE_GUSTO',
  territory_patron: 'MECENATE_TERRITORIO',
  charismatic_taste: 'CARISMATICO_GUSTO',
};
