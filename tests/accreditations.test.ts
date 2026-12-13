// Accrediti evento (§5.2, §7): tutto nasce dalla prenotazione; il QR community
// apre il link di conferma della presenza; check-in riservato all'organizzatore.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  accreditationTypeFor,
  bookExperience,
  checkInAccreditation,
  confirmAccreditation,
  eventRoster,
  findAccreditationByToken,
  listAccreditations,
} from '../src/lib/service';

describe('1) Idoneità all’accredito', () => {
  it('Community Chef → showcooking, Carismatico → VIP, Mecenate/press → giuria popolare', () => {
    const state = buildSeed();
    const u = (id: string) => state.users.find((x) => x.id === id)!;
    assert.equal(accreditationTypeFor(u('u_chef')), 'showcooking');
    assert.equal(accreditationTypeFor(u('u_carismatico')), 'vip_guest');
    assert.equal(accreditationTypeFor(u('u_mecenate')), 'popular_jury');
    assert.equal(accreditationTypeFor(u('u_press')), 'popular_jury');
    assert.equal(accreditationTypeFor(u('u_votante')), null);
  });
});

/** Rimuove prenotazioni/accrediti preesistenti per simulare un utente al primo acquisto. */
function clearBookings(state: ReturnType<typeof buildSeed>, userId: string) {
  state.experienceBookings = state.experienceBookings.filter((b) => b.user_id !== userId);
  state.accreditations = state.accreditations.filter((a) => a.user_id !== userId);
}

describe('2) L’accredito nasce dalla prenotazione', () => {
  it('prenotazione idonea su evento dal vivo → booking + accredito emesso', () => {
    const state = buildSeed();
    const chef = state.users.find((u) => u.id === 'u_chef')!;
    clearBookings(state, chef.id);
    const res = bookExperience(state, chef, 'exp_5');
    assert.equal(res.ok, true);
    assert.ok(res.booking);
    assert.ok(res.accreditation, 'accredito emesso con la prenotazione');
    assert.equal(res.accreditation!.status, 'issued');
    assert.equal(res.accreditation!.type, 'showcooking');
    assert.ok(res.accreditation!.qr_token.includes('.'), 'QR firmato');
    assert.equal(res.booking!.experience_id, 'exp_5');
  });

  it('utente non idoneo prenota ma non riceve accredito', () => {
    const state = buildSeed();
    const voter = state.users.find((u) => u.id === 'u_pend_1')!;
    const res = bookExperience(state, voter, 'exp_5');
    assert.equal(res.ok, true);
    assert.equal(res.accreditation, null);
    assert.equal(res.eligibility, null);
  });

  it('la prenotazione su un’esperienza non-evento non genera accredito', () => {
    const state = buildSeed();
    const chef = state.users.find((u) => u.id === 'u_admin')!;
    const res = bookExperience(state, chef, 'exp_2'); // tour della filiera, categoria 2
    assert.equal(res.ok, true);
    assert.equal(res.accreditation, null);
  });

  it('niente doppie prenotazioni né overbooking', () => {
    const state = buildSeed();
    const chef = state.users.find((u) => u.id === 'u_chef')!;
    clearBookings(state, chef.id);
    const first = bookExperience(state, chef, 'exp_5');
    assert.equal(first.ok, true);
    const second = bookExperience(state, chef, 'exp_5');
    assert.equal(second.ok, false);
    assert.match(second.reason ?? '', /già attiva/);

    const exp = state.experiences.find((e) => e.id === 'exp_1')!;
    exp.booked = exp.capacity;
    const full = bookExperience(state, chef, 'exp_1');
    assert.equal(full.ok, false);
    assert.match(full.reason ?? '', /esauriti/);
  });
});

describe('3) QR community → conferma della presenza', () => {
  it('il token apre l’accredito e il titolare conferma la presenza', () => {
    const state = buildSeed();
    const chef = state.users.find((u) => u.id === 'u_chef')!;
    const acc = state.accreditations.find((a) => a.user_id === chef.id)!;

    const view = findAccreditationByToken(state, acc.qr_token);
    assert.ok(view);
    assert.equal(view!.experience?.id, 'exp_5');
    assert.equal(view!.holder?.name, chef.name);

    const res = confirmAccreditation(state, acc.qr_token, chef.id);
    assert.equal(res.ok, true);
    assert.equal(acc.status, 'confirmed');
    assert.ok(acc.confirmed_at, 'timestamp di conferma registrato');
  });

  it('la conferma è idempotente', () => {
    const state = buildSeed();
    const chef = state.users.find((u) => u.id === 'u_chef')!;
    const acc = state.accreditations.find((a) => a.user_id === chef.id)!;
    confirmAccreditation(state, acc.qr_token, chef.id);
    const again = confirmAccreditation(state, acc.qr_token, chef.id);
    assert.equal(again.ok, true);
    assert.equal(again.already, true);
  });

  it('un altro utente non può confermare l’accredito altrui', () => {
    const state = buildSeed();
    const acc = state.accreditations.find((a) => a.id === 'acc_1')!;
    const res = confirmAccreditation(state, acc.qr_token, 'u_votante');
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /altro utente/);
    assert.equal(acc.status, 'issued');
  });

  it('token manomesso rifiutato', () => {
    const state = buildSeed();
    const acc = state.accreditations.find((a) => a.id === 'acc_1')!;
    const tampered = acc.qr_token.slice(0, -4) + 'AAAA';
    assert.equal(findAccreditationByToken(state, tampered), null);
    const res = confirmAccreditation(state, tampered, 'u_chef');
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /non valido|manomesso/);
  });
});

describe('4) Check-in e roster organizzatore', () => {
  it('il check-in richiede presenza confermata e struttura proprietaria', () => {
    const state = buildSeed();
    const issued = state.accreditations.find((a) => a.status === 'issued')!;

    const tooEarly = checkInAccreditation(state, issued.id, 'u_hotel'); // owner di v_offida
    assert.equal(tooEarly.ok, false);
    assert.match(tooEarly.reason ?? '', /non confermata/);

    confirmAccreditation(state, issued.qr_token, issued.user_id);
    const wrongActor = checkInAccreditation(state, issued.id, 'u_ristoratore');
    assert.equal(wrongActor.ok, false);
    assert.match(wrongActor.reason ?? '', /organizzatrice/);

    const ok = checkInAccreditation(state, issued.id, 'u_hotel');
    assert.equal(ok.ok, true);
    assert.equal(issued.status, 'checked_in');
  });

  it('il roster evento elenca accreditati, stato e profilo', () => {
    const state = buildSeed();
    const roster = eventRoster(state, 'exp_5');
    assert.equal(roster.length, 2);
    assert.ok(roster.some((r) => r.type === 'showcooking'));
    assert.ok(roster.some((r) => r.status === 'confirmed'));
    assert.ok(roster.every((r) => r.holder?.name));
  });

  it('listAccreditations restituisce solo quelli del titolare', () => {
    const state = buildSeed();
    const mine = listAccreditations(state, 'u_chef');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].experience?.id, 'exp_5');
  });
});
