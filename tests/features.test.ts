// Composer ricetta B2B (§3.1), itinerario dinamico (§7) e press kit (§6).

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import { buildItinerary, createVenueRecipe, pressKitMarkdown } from '../src/lib/service';

const INGREDIENTS = [
  { name: 'Farina di grano duro', producer: 'Molino Jesi', certification: 'Locale' as const, province: 'AN' as const, quantity: '500 g' },
  { name: 'Olio EVO del Conero', producer: 'Frantoio Conero', certification: 'DOP' as const, province: 'AN' as const, quantity: '50 ml' },
];

describe('1) Composer ricetta B2B', () => {
  it('la struttura proprietaria pubblica una ricetta con filiera mappata', () => {
    const state = buildSeed();
    const before = state.venues.find((v) => v.id === 'v_bellini')!.visibility_score;
    const res = createVenueRecipe(state, {
      venueId: 'v_bellini',
      actorId: 'u_ristoratore',
      title: 'Tagliatelle al nero di seppia',
      story: 'Piatto di mare della Riviera del Conero.',
      mode: 'contest',
      originTown: 'Ancona',
      ingredients: INGREDIENTS,
      techniques: ['Sfogliatura a mano', 'Cottura in padella'],
      allergens: ['Glutine', 'Uova', 'Molluschi'],
    });
    assert.equal(res.ok, true);
    const recipe = res.recipe!;
    assert.equal(recipe.venue_id, 'v_bellini');
    assert.equal(recipe.province_origin, 'AN');
    assert.equal(recipe.mode, 'contest');
    assert.equal(recipe.ingredients.length, 2);
    assert.equal(recipe.ingredients[1].certification, 'DOP');
    assert.deepEqual(recipe.allergens, ['Glutine', 'Uova', 'Molluschi']);
    assert.equal(state.recipes.filter((r) => r.id === recipe.id).length, 1);
    assert.ok(state.venues.find((v) => v.id === 'v_bellini')!.visibility_score > before);
  });

  it('rifiuta la pubblicazione da parte di un utente che non possiede la struttura', () => {
    const state = buildSeed();
    const res = createVenueRecipe(state, {
      venueId: 'v_bellini',
      actorId: 'u_votante',
      title: 'Ricetta non autorizzata',
      story: '',
      mode: 'menu_lab',
      ingredients: INGREDIENTS,
      techniques: [],
      allergens: [],
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /proprietaria/);
  });

  it('rifiuta ingredienti senza produttore (filiera obbligatoria)', () => {
    const state = buildSeed();
    const res = createVenueRecipe(state, {
      venueId: 'v_bellini',
      actorId: 'u_ristoratore',
      title: 'Ricetta senza filiera',
      story: '',
      mode: 'menu_lab',
      ingredients: [{ name: 'Pomodoro', producer: '  ', certification: null, province: 'AN' }],
      techniques: [],
      allergens: [],
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /produttore mancante/);
  });

  it('rifiuta una ricetta senza ingredienti e con titolo troppo corto', () => {
    const state = buildSeed();
    const empty = createVenueRecipe(state, {
      venueId: 'v_bellini',
      actorId: 'u_ristoratore',
      title: 'Piatto di prova',
      story: '',
      mode: 'menu_lab',
      ingredients: [],
      techniques: [],
      allergens: [],
    });
    assert.equal(empty.ok, false);
    assert.match(empty.reason ?? '', /almeno un ingrediente/);

    const short = createVenueRecipe(state, {
      venueId: 'v_bellini',
      actorId: 'u_ristoratore',
      title: 'Ok',
      story: '',
      mode: 'menu_lab',
      ingredients: INGREDIENTS,
      techniques: [],
      allergens: [],
    });
    assert.equal(short.ok, false);
    assert.match(short.reason ?? '', /troppo corto/);
  });
});

describe('2) Itinerario dinamico dalle ricette votate', () => {
  it('genera una tappa per provincia votata, senza duplicati', () => {
    const state = buildSeed();
    const itinerary = buildItinerary(state, 'u_votante');
    assert.equal(itinerary.generated_from, 'voted_recipes');
    assert.ok(itinerary.votedRecipes > 0);
    assert.ok(itinerary.stops.length > 0);
    const provinces = itinerary.stops.map((s) => s.province);
    assert.equal(new Set(provinces).size, provinces.length, 'una sola tappa per provincia');
    assert.deepEqual(itinerary.provincesCovered, provinces);
    itinerary.stops.forEach((s, i) => assert.equal(s.order, i + 1));
  });

  it('collega le esperienze turistiche e calcola il totale', () => {
    const state = buildSeed();
    const itinerary = buildItinerary(state, 'u_votante');
    const withExperience = itinerary.stops.filter((s) => s.experience);
    assert.ok(withExperience.length > 0, 'almeno una tappa con esperienza');
    const sum = withExperience.reduce((acc, s) => acc + (s.experience?.price_eur ?? 0), 0);
    assert.equal(itinerary.totalPrice, sum);
  });

  it('senza voti parte dalla classifica (fallback proponibile)', () => {
    const state = buildSeed();
    const noVoter = state.users.find((u) => !state.votes.some((v) => v.user_id === u.id))!;
    assert.ok(noVoter, 'esiste un utente demo senza voti');
    const itinerary = buildItinerary(state, noVoter.id);
    assert.equal(itinerary.generated_from, 'leaderboard');
    assert.equal(itinerary.votedRecipes, 0);
    assert.ok(itinerary.stops.length >= 1);
  });

  it('un utente senza voti ma con visite precedenti non rompe il calcolo', () => {
    const state = buildSeed();
    const itinerary = buildItinerary(state);
    assert.equal(itinerary.generated_from, 'leaderboard');
    assert.ok(itinerary.totalPrice >= 0);
  });
});

describe('3) Press kit scaricabile', () => {
  it('il dossier contiene storia, filiera, engagement e valutazioni', () => {
    const state = buildSeed();
    const md = pressKitMarkdown(state, 'r_stoccafisso')!;
    assert.ok(md);
    assert.match(md, /# Press kit — Stoccafisso all/);
    assert.match(md, /## Filiera e tracciabilità dei produttori/);
    assert.match(md, /Pesca Ancona/);
    assert.match(md, /Voti giuria popolare/);
    assert.match(md, /Punteggio composto/);
    assert.match(md, /## Valutazioni tecniche/);
  });

  it('include le varianti adottate fuori-menu con il nome dell’autore', () => {
    const state = buildSeed();
    const md = pressKitMarkdown(state, 'r_maccheroncini')!;
    assert.match(md, /Varianti della community/);
    assert.match(md, /plant-based/);
    assert.match(md, /adottata fuori-menu/);
    assert.match(md, /Alessandro Greco/);
  });

  it('restituisce null per una ricetta inesistente', () => {
    const state = buildSeed();
    assert.equal(pressKitMarkdown(state, 'r_inesistente'), null);
  });
});
