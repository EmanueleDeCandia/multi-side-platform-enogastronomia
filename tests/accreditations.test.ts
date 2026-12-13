// Accrediti evento (§5.2, §7): tutto nasce dalla prenotazione; il QR community
// apre il link di conferma della presenza; check-in riservato all'organizzatore.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  accreditationTypeFor,
  bookExperience,
  bookingPrice,
  checkInAccreditation,
  confirmAccreditation,
  eventRoster,
  findAccreditationByToken,
  hasPrizeDiscount,
  listAccreditations,
  payAccreditation,
} from '../src/lib/service';

const EVENT = { category: 5 };
const LOCAL = { category: 1 };

describe('1) Ogni utente ha un QR: tipologia e sconto premio', () => {
  it('i profili d’onore hanno la tipologia dedicata sugli eventi dal vivo', () => {
    const state = buildSeed();
    const u = (id: string) => state.users.find((x) => x.id === id)!;
    assert.equal(accreditationTypeFor(u('u_chef'), EVENT), 'showcooking');
    assert.equal(accreditationTypeFor(u('u_carismatico'), EVENT), 'vip_guest');
    assert.equal(accreditationTypeFor(u('u_mecenate'), EVENT), 'popular_jury');
    assert.equal(accreditationTypeFor(u('u_press'), EVENT), 'popular_jury');
  });

  it('votanti, ambasciatori e non votanti ricevono comunque un QR (visitor)', () => {
    const state = buildSeed();
    const u = (id: string) => state.users.find((x) => x.id === id)!;
    assert.equal(accreditationTypeFor(u('u_votante'), EVENT), 'visitor');
    assert.equal(accreditationTypeFor(u('u_ambasciatore'), LOCAL), 'visitor');
    assert.equal(accreditationTypeFor(u('u_pend_1'), LOCAL), 'visitor');
    // sugli eventi dal vivo un profilo d'onore conserva la tipologia
    assert.equal(accreditationTypeFor(u('u_chef'), LOCAL), 'visitor');
  });

  it('lo sconto 20% spetta dal primo livello di premio (Ambasciatore) in su', () => {
    const state = buildSeed();
    const u = (id: string) => state.users.find((x) => x.id === id)!;
    assert.equal(hasPrizeDiscount(u('u_pend_1')), false);
    assert.equal(hasPrizeDiscount(u('u_votante')), false); // solo Votante Attivo, nessun premio
    assert.equal(hasPrizeDiscount(u('u_ambasciatore')), true); // primo premio = 20%
    assert.equal(hasPrizeDiscount(u('u_mecenate')), true);

    assert.deepEqual(bookingPrice(u('u_ambasciatore'), 45, 2), { base: 90, discount: 18, amount: 72 });
    assert.deepEqual(bookingPrice(u('u_pend_1'), 45, 2), { base: 90, discount: 0, amount: 90 });
  });
});

/** Rimuove prenotazioni/accrediti preesistenti per simulare un utente al primo acquisto. */
function clearBookings(state: ReturnType<typeof buildSeed>, userId: string) {
  state.experienceBookings = state.experienceBookings.filter((b) => b.user_id !== userId);
  state.accreditations = state.accreditations.filter((a) => a.user_id !== userId);
}

describe('2) L’accredito nasce dalla prenotazione', () => {
  it('prenotazione su evento dal vivo → booking + accredito con QR', () => {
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

  it('anche un utente senza voti né premi prenota e riceve il QR (visitor)', () => {
    const state = buildSeed();
    const voter = state.users.find((u) => u.id === 'u_pend_1')!;
    const res = bookExperience(state, voter, 'exp_1', 1, 'onsite');
    assert.equal(res.ok, true);
    assert.equal(res.accreditation?.type, 'visitor');
    assert.equal(res.accreditation?.payment_status, 'due');
    assert.equal(res.accreditation?.amount_eur, 45);
    assert.equal(res.accreditation?.discount_eur, 0);
  });

  it('un’esperienza locale emette il QR con sconto premio 20% se spettante', () => {
    const state = buildSeed();
    const amb = state.users.find((u) => u.id === 'u_ambasciatore')!;
    clearBookings(state, amb.id);
    const res = bookExperience(state, amb, 'exp_1'); // cooking class, categoria 1
    assert.equal(res.ok, true);
    assert.equal(res.accreditation?.type, 'visitor');
    assert.equal(res.accreditation?.price_eur, 45);
    assert.equal(res.accreditation?.discount_eur, 9);
    assert.equal(res.accreditation?.amount_eur, 36);
  });

  it('pagamento online saldato subito, alla presenza resta dovuto', () => {
    const state = buildSeed();
    const a = state.users.find((u) => u.id === 'u_pend_1')!;
    const b = state.users.find((u) => u.id === 'u_pend_2')!;
    const online = bookExperience(state, a, 'exp_1', 1, 'online');
    const onsite = bookExperience(state, b, 'exp_1', 1, 'onsite');
    assert.equal(online.accreditation?.payment_status, 'paid');
    assert.ok(online.accreditation?.paid_at);
    assert.equal(onsite.accreditation?.payment_status, 'due');
    assert.equal(onsite.accreditation?.paid_at, null);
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
    const issued = state.accreditations.find((a) => a.id === 'acc_1')!;

    const tooEarly = checkInAccreditation(state, issued.id, 'u_hotel'); // owner di v_offida
    assert.equal(tooEarly.ok, false);
    assert.match(tooEarly.reason ?? '', /non confermata/);

    confirmAccreditation(state, issued.qr_token, issued.user_id);
    const wrongActor = checkInAccreditation(state, issued.id, 'u_ristoratore');
    assert.equal(wrongActor.ok, false);
    assert.match(wrongActor.reason ?? '', /organizzatrice/);

    const unpaid = checkInAccreditation(state, issued.id, 'u_hotel');
    assert.equal(unpaid.ok, false);
    assert.match(unpaid.reason ?? '', /pagamento non registrato/);

    const ok = checkInAccreditation(state, issued.id, 'u_hotel', { collectPayment: true });
    assert.equal(ok.ok, true);
    assert.equal(issued.status, 'checked_in');
    assert.equal(issued.payment_status, 'paid');
  });

  it('chi paga online non richiede incasso alla presenza', () => {
    const state = buildSeed();
    const paid = state.accreditations.find((a) => a.id === 'acc_2')!;
    const ok = checkInAccreditation(state, paid.id, 'u_hotel');
    assert.equal(ok.ok, true);
    assert.equal(paid.status, 'checked_in');
  });

  it('il roster evento elenca accreditati, stato, pagamento e profilo', () => {
    const state = buildSeed();
    const roster = eventRoster(state, 'exp_5');
    assert.equal(roster.length, 2);
    assert.ok(roster.some((r) => r.type === 'showcooking'));
    assert.ok(roster.some((r) => r.status === 'confirmed'));
    assert.ok(roster.every((r) => r.holder?.name));
    assert.ok(roster.some((r) => r.paymentStatus === 'due' && r.amountEur === 50));
  });

  it('listAccreditations restituisce solo quelli del titolare', () => {
    const state = buildSeed();
    const mine = listAccreditations(state, 'u_chef');
    assert.equal(mine.length, 1);
    assert.equal(mine[0].experience?.id, 'exp_5');
  });
});

describe('5) Pagamento alla presenza dal QR', () => {
  it('il titolare salda l’importo dovuto dal QR', () => {
    const state = buildSeed();
    const acc = state.accreditations.find((a) => a.id === 'acc_3')!;
    assert.equal(acc.payment_status, 'due');
    const res = payAccreditation(state, acc.qr_token, acc.user_id);
    assert.equal(res.ok, true);
    assert.equal(acc.payment_status, 'paid');
    assert.ok(acc.paid_at);
  });

  it('il pagamento è idempotente', () => {
    const state = buildSeed();
    const acc = state.accreditations.find((a) => a.id === 'acc_3')!;
    payAccreditation(state, acc.qr_token, acc.user_id);
    const again = payAccreditation(state, acc.qr_token, acc.user_id);
    assert.equal(again.ok, true);
    assert.equal(again.already, true);
  });

  it('nessuno può pagare l’accredito di un altro', () => {
    const state = buildSeed();
    const acc = state.accreditations.find((a) => a.id === 'acc_3')!;
    const res = payAccreditation(state, acc.qr_token, 'u_votante');
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /altro utente/);
    assert.equal(acc.payment_status, 'due');
  });

  it('token manomesso non consente pagamenti', () => {
    const state = buildSeed();
    const acc = state.accreditations.find((a) => a.id === 'acc_3')!;
    const res = payAccreditation(state, acc.qr_token + 'xx', acc.user_id);
    assert.equal(res.ok, false);
  });
});
