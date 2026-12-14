// Modello admin/utenti: appartenenze alle strutture, scope dei dati e
// proiezioni pubbliche. Verifica che il profilo e le API non espongano dati
// di altri utenti o aree riservate.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  accountContext,
  accessibleVenues,
  canManageVenue,
  canOperateVenue,
  canViewGlobalMetrics,
  isAdmin,
  managedVenues,
  maskEmail,
  membershipFor,
  membershipsOf,
  publicUser,
} from '../src/lib/authz';
import {
  adminOverview,
  createChallenge,
  referralGraph,
  registerWithReferral,
  staffAttribution,
  venueDailyPin,
} from '../src/lib/service';
import { dailyPin } from '../src/lib/domain';

const state = () => buildSeed();
const user = (s: ReturnType<typeof state>, id: string) => s.users.find((u) => u.id === id)!;

describe('Modello — appartenenze alle strutture', () => {
  it('ogni struttura ha un owner esplicito nel seed', () => {
    const s = state();
    for (const venue of s.venues) {
      const owner = membershipFor(s, venue.owner_user_id, venue.id);
      assert.ok(owner, `owner mancante per ${venue.id}`);
      assert.equal(owner!.role, 'owner');
    }
    assert.ok(s.venueMemberships.some((m) => m.role === 'staff'));
    assert.ok(s.venueMemberships.some((m) => m.role === 'manager'));
  });

  it('owner, manager, staff e estranei hanno permessi distinti', () => {
    const s = state();
    const owner = user(s, 'u_ristoratore');
    const manager = user(s, 'u_chef');
    const staff = user(s, 'u_votante');
    const stranger = user(s, 'u_press');

    assert.equal(canManageVenue(s, owner, 'v_bellini'), true);
    assert.equal(canManageVenue(s, manager, 'v_campofilone'), true);
    assert.equal(canManageVenue(s, manager, 'v_bellini'), false);
    assert.equal(canManageVenue(s, staff, 'v_bellini'), false, 'lo staff non gestisce');
    assert.equal(canOperateVenue(s, staff, 'v_bellini'), true, 'lo staff opera in sala');
    assert.equal(canOperateVenue(s, stranger, 'v_bellini'), false);
  });

  it('l’admin è trasversale e vede le metriche globali', () => {
    const s = state();
    const admin = user(s, 'u_admin');
    assert.equal(isAdmin(admin), true);
    assert.equal(canViewGlobalColors(admin), true);
    assert.equal(canManageVenue(s, admin, 'v_offida'), true);
    assert.equal(managedVenues(s, admin).length, s.venues.length);
    const normal = user(s, 'u_votante');
    assert.equal(canViewGlobalColors(normal), false);
    assert.equal(canManageVenue(s, normal, 'v_offida'), false);
  });

  it('gli scope sono elencati per profilo, header e pagine riservate', () => {
    const s = state();
    const ownerCtx = accountContext(s, user(s, 'u_ristoratore'));
    assert.equal(ownerCtx.admin, false);
    assert.equal(ownerCtx.capabilities.globalMetrics, false);
    assert.deepEqual(ownerCtx.capabilities.venueDashboard.sort(), ['v_bellini', 'v_campofilone', 'v_treia']);

    const staffCtx = accountContext(s, user(s, 'u_votante'));
    assert.equal(staffCtx.capabilities.venueDashboard.length, 0, 'lo staff non ha dashboard gestionale');
    assert.deepEqual(staffCtx.capabilities.onsiteOperations, ['v_bellini']);

    const adminCtx = accountContext(s, user(s, 'u_admin'));
    assert.equal(adminCtx.capabilities.globalMetrics, true);
    assert.equal(adminCtx.venues.length, s.venues.length);
  });

  it('membershipsOf non duplica owner storici e accessibili restano coerenti', () => {
    const s = state();
    const owner = user(s, 'u_hotel');
    const rows = membershipsOf(s, owner.id);
    assert.equal(rows.filter((m) => m.venue_id === 'v_conero').length, 1);
    assert.deepEqual(accessibleVenues(s, owner).map((v) => v.id).sort(), ['v_conero', 'v_offida']);
  });
});

// alias per leggibilità del test
function canViewGlobalColors(u: Parameters<typeof canViewGlobalMetrics>[0]) {
  return canViewGlobalMetrics(u);
}

describe('Privacy delle proiezioni', () => {
  it('publicUser non espone email né dispositivo', () => {
    const s = state();
    const p = publicUser(user(s, 'u_votante'))!;
    assert.deepEqual(Object.keys(p).sort(), ['id', 'name', 'role', 'status_tier']);
    assert.equal('email' in p, false);
    assert.equal('device_id' in p, false);
  });

  it('il grafo referral del profilo non contiene email o device di altri utenti', () => {
    const s = state();
    const graph = referralGraph(s, 'u_votante')!;
    assert.ok(graph.edges.length > 0);
    assert.equal(graph.upline, null);
    for (const edge of graph.edges) {
      assert.equal('email' in (edge.referred ?? {}), false);
      assert.equal('device_id' in (edge.referred ?? {}), false);
    }
    const withUpline = referralGraph(s, 'u_conv_1')!;
    assert.ok(withUpline.upline);
    assert.equal('email' in (withUpline.upline!.referrer ?? {}), false);
    const dump = JSON.stringify({ edges: graph.edges, tree: graph.tree });
    assert.equal(dump.includes('@example.it'), false);
  });

  it('le email sono mascherate per chi non è admin', () => {
    assert.equal(maskEmail('paolo@cronaca-marche.it'), 'pa***@cronaca-marche.it');
    assert.equal(maskEmail('nonvalida'), '***');
  });
});

describe('Autorizzazioni operative', () => {
  it('lo staff attribuisce in presenza, ma non vede il PIN', () => {
    const s = state();
    const staff = user(s, 'u_votante');
    const pin = venueDailyPin(s, 'v_bellini', staff.id);
    assert.equal(pin.ok, false);

    const reg = registerWithReferral(s, {
      name: 'Cliente Staff',
      email: 'staff-authz@test.it',
      deviceId: 'dev-staff-authz',
    });
    const res = staffAttribution(
      s,
      staff.id,
      'v_bellini',
      user(s, 'u_ambasciatore').referral_code,
      reg.user!.email,
      dailyPin('v_bellini'),
    );
    assert.equal(res.ok, true, 'lo staff di sala può attribuire in presenza');
    const stranger = user(s, 'u_press');
    const ko = staffAttribution(s, stranger.id, 'v_bellini', user(s, 'u_ambasciatore').referral_code, reg.user!.email, dailyPin('v_bellini'));
    assert.equal(ko.ok, false);
    const ownerPin = venueDailyPin(s, 'v_bellini', 'u_ristoratore');
    assert.equal(ownerPin.ok, true);
    const managerPin = venueDailyPin(s, 'v_campofilone', 'u_chef');
    assert.equal(managerPin.ok, true);
  });

  it('un manager può lanciare una sfida sulla propria struttura, non su altre', () => {
    const s = state();
    const manager = user(s, 'u_chef');
    const ok = createChallenge(s, {
      venueId: 'v_campofilone',
      recipeId: 'r_maccheroncini',
      title: 'Sfida del manager',
      brief: '',
      deadline: '2026-06-30',
      actorId: manager.id,
    });
    assert.equal(ok.ok, true);
    const ko = createChallenge(s, {
      venueId: 'v_bellini',
      recipeId: 'r_stoccafisso',
      title: 'Sfida fuori struttura',
      brief: '',
      deadline: '2026-06-30',
      actorId: manager.id,
    });
    assert.equal(ko.ok, false);
  });

  it('la panoramica admin è un aggregato senza dati personali', () => {
    const s = state();
    const overview = adminOverview(s);
    assert.equal(overview.users, s.users.length);
    assert.equal(overview.venues, s.venues.length);
    assert.equal(overview.campaigns, s.campaigns.length);
    const dump = JSON.stringify(overview);
    assert.equal(dump.includes('@'), false);
    assert.equal(dump.includes('Bellini'), false);
  });
});
