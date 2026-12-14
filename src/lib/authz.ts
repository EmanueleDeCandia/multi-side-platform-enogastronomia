// ── Autorizzazioni e scope dei dati ──────────────────────────────────────────
// Modello: un account (User) ha un ruolo personale e, se lavora in struttura,
// una o più appartenenze (VenueMembership: owner | manager | staff). L'admin è
// trasversale. Ogni vista e ogni API derivano i permessi da qui, non dal fatto
// che un utente sia "il primo" o "un qualsiasi utente registrato".

import type { DbState, User, Venue, VenueMemberRole, VenueMembership } from './types';

/** Proiezione pubblica di un utente: mai email, device o dati di contatto. */
export interface PublicUser {
  id: string;
  name: string;
  role: User['role'];
  status_tier: User['status_tier'];
}

export function publicUser(user: User | null | undefined): PublicUser | null {
  if (!user) return null;
  return { id: user.id, name: user.name, role: user.role, status_tier: user.status_tier };
}

export function isAdmin(user: User | null | undefined): boolean {
  return Boolean(user && user.role === 'admin');
}

/**
 * Appartenenza effettiva: le righe della tabella hanno precedenza; in mancanza
 * (dati storici) l'owner della struttura resta owner.
 */
export function membershipFor(state: DbState, userId: string, venueId: string): VenueMembership | null {
  const explicit = state.venueMemberships.find((m) => m.user_id === userId && m.venue_id === venueId);
  if (explicit) return explicit;
  const venue = state.venues.find((v) => v.id === venueId);
  if (venue && venue.owner_user_id === userId) {
    return { id: `derived_${userId}_${venueId}`, user_id: userId, venue_id: venueId, role: 'owner', granted_at: venue.id };
  }
  return null;
}

export function membershipsOf(state: DbState, userId: string): VenueMembership[] {
  const seen = new Map<string, VenueMembership>();
  for (const m of state.venueMemberships.filter((x) => x.user_id === userId)) seen.set(m.venue_id, m);
  for (const v of state.venues) {
    if (v.owner_user_id === userId && !seen.has(v.id)) {
      seen.set(v.id, { id: `derived_${userId}_${v.id}`, user_id: userId, venue_id: v.id, role: 'owner', granted_at: v.id });
    }
  }
  return [...seen.values()];
}

/** Strutture che l'utente può governare (owner o manager). */
export function managedVenues(state: DbState, user: User): Venue[] {
  if (isAdmin(user)) return state.venues;
  const ids = new Set(
    membershipsOf(state, user.id)
      .filter((m) => m.role === 'owner' || m.role === 'manager')
      .map((m) => m.venue_id),
  );
  return state.venues.filter((v) => ids.has(v.id));
}

/** Strutture in cui l'utente opera, anche solo come staff. */
export function accessibleVenues(state: DbState, user: User): Venue[] {
  if (isAdmin(user)) return state.venues;
  const ids = new Set(membershipsOf(state, user.id).map((m) => m.venue_id));
  return state.venues.filter((v) => ids.has(v.id));
}

/** Analitiche, campagne, PIN: owner/manager (o admin). */
export function canManageVenue(state: DbState, user: User, venueId: string): boolean {
  if (isAdmin(user)) return true;
  const membership = membershipFor(state, user.id, venueId);
  return Boolean(membership && (membership.role === 'owner' || membership.role === 'manager'));
}

/** Operazioni di sala: QR, roster, riscatto voucher, attribuzione (staff incluso). */
export function canOperateVenue(state: DbState, user: User, venueId: string): boolean {
  if (isAdmin(user)) return true;
  return Boolean(membershipFor(state, user.id, venueId));
}

/** Le metriche globali di piattaforma sono riservate all'organizzazione. */
export function canViewGlobalMetrics(user: User | null | undefined): boolean {
  return isAdmin(user);
}

export type VenueCapability = 'owner' | 'manager' | 'staff';

export interface AccountContext {
  admin: boolean;
  role: User['role'];
  venues: Array<{ id: string; name: string; role: VenueCapability }>;
  capabilities: {
    globalMetrics: boolean;
    campaigns: string[];
    venueDashboard: string[];
    onsiteOperations: string[];
  };
}

/** Contesto unico usato da profilo, header e pagine riservate. */
export function accountContext(state: DbState, user: User): AccountContext {
  const admin = isAdmin(user);
  const memberships = membershipsOf(state, user.id);
  const venues = admin
    ? state.venues.map((v) => ({ id: v.id, name: v.name, role: 'manager' as VenueCapability }))
    : memberships
        .map((m) => {
          const venue = state.venues.find((v) => v.id === m.venue_id);
          return venue ? { id: venue.id, name: venue.name, role: m.role as VenueCapability } : null;
        })
        .filter((v): v is { id: string; name: string; role: VenueCapability } => v !== null);

  const dashboard = isAdmin(user)
    ? state.venues.map((v) => v.id)
    : venues.filter((v) => v.role !== 'staff').map((v) => v.id);
  const operations = isAdmin(user) ? state.venues.map((v) => v.id) : venues.map((v) => v.id);
  const campaigns = isAdmin(user) ? state.venues.map((v) => v.id) : venues.filter((v) => v.role !== 'staff').map((v) => v.id);

  return {
    admin: isAdmin(user),
    role: user.role,
    venues,
    capabilities: {
      globalMetrics: isAdmin(user),
      campaigns,
      venueDashboard: dashboard,
      onsiteOperations: operations,
    },
  };
}

/** Email mascherata per chi gestisce un invito senza essere admin. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

export type { VenueMemberRole };
