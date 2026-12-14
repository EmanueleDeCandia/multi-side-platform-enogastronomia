// Sfide di Variazione (§3.2): lancio da parte della struttura, partecipazione
// degli utenti con vincolo di ricetta/stato, premiazione della migliore con
// adozione fuori-menu, menzione dell'autore e badge.

process.env.MARCHE_NO_PERSIST = '1';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed } from '../src/lib/seed';
import {
  closeChallenge,
  createChallenge,
  createUgc,
  challengeStats,
  listChallenges,
} from '../src/lib/service';

const VARIANT = (title: string) => ({
  title,
  modifiedIngredients: [
    { name: 'Pecorino marchigiano', producer: 'Caseificio dei Sibillini', certification: 'Locale' as const, province: 'MC' as const },
  ],
  modifiedTechniques: ['Cottura al forno'],
  tastingNotes: 'Nota di prova',
  mediaUrls: [],
});

describe('1) Lancio della sfida', () => {
  it('la struttura proprietaria può lanciare una sfida su una propria ricetta', () => {
    const state = buildSeed();
    const res = createChallenge(state, {
      venueId: 'v_treia',
      recipeId: 'r_cacciannanz',
      title: 'Cacciannanz con farina integrale',
      brief: 'Stessa sfoglia, cereali diversi.',
      deadline: '2026-04-30',
      actorId: 'u_ristoratore',
    });
    assert.equal(res.ok, true);
    assert.equal(res.challenge?.status, 'open');
    assert.equal(res.challenge?.venue_id, 'v_treia');
  });

  it('rifiuta la sfida se l’attore non gestisce la struttura', () => {
    const state = buildSeed();
    const res = createChallenge(state, {
      venueId: 'v_treia',
      recipeId: 'r_cacciannanz',
      title: 'Sfida non autorizzata',
      brief: '',
      deadline: '2026-04-30',
      actorId: 'u_votante',
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /gestisce la struttura/);
  });

  it('rifiuta la sfida su una ricetta di un’altra struttura', () => {
    const state = buildSeed();
    const res = createChallenge(state, {
      venueId: 'v_treia',
      recipeId: 'r_stoccafisso', // è di v_bellini
      title: 'Sfida fuori perimetro',
      brief: '',
      deadline: '2026-04-30',
      actorId: 'u_ristoratore',
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /non appartiene/);
  });

  it('non possono esistere due sfide aperte sulla stessa ricetta', () => {
    const state = buildSeed();
    const res = createChallenge(state, {
      venueId: 'v_treia',
      recipeId: 'r_calcioni', // ch_1 è aperta
      title: 'Doppia sfida sui calcioni',
      brief: '',
      deadline: '2026-05-01',
      actorId: 'u_ristoratore',
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /già una sfida aperta/);
  });
});

describe('2) Partecipazione con la variante UGC', () => {
  it('la variante pubblicata dentro la sfida viene tracciata', () => {
    const state = buildSeed();
    const before = challengeStats(state, 'ch_2').participants;
    const res = createUgc(state, {
      baseRecipeId: 'r_stoccafisso',
      authorId: 'u_votante',
      challengeId: 'ch_2',
      ...VARIANT('Stoccafisso senza glutine con polenta'),
    });
    assert.equal(res.ok, true);
    assert.equal(res.variation.challenge_id, 'ch_2');
    assert.equal(challengeStats(state, 'ch_2').participants, before + 1);
  });

  it('rifiuta la partecipazione a una sfida chiusa', () => {
    const state = buildSeed();
    const res = createUgc(state, {
      baseRecipeId: 'r_maccheroncini',
      authorId: 'u_votante',
      challengeId: 'ch_3', // chiusa
      ...VARIANT('Variante tardiva'),
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /già chiusa/);
  });

  it('rifiuta la partecipazione a una sfida di un’altra ricetta', () => {
    const state = buildSeed();
    const res = createUgc(state, {
      baseRecipeId: 'r_calcioni',
      authorId: 'u_votante',
      challengeId: 'ch_2', // la sfida è sullo stoccafisso
      ...VARIANT('Variante fuori tema'),
    });
    assert.equal(res.ok, false);
    assert.match(res.reason ?? '', /non riguarda questa ricetta/);
  });

  it('senza sfida la variante resta libera (challenge_id null)', () => {
    const state = buildSeed();
    const res = createUgc(state, {
      baseRecipeId: 'r_pincinelle',
      authorId: 'u_votante',
      ...VARIANT('Pincinelle al ragù vegetale'),
    });
    assert.equal(res.ok, true);
    assert.equal(res.variation.challenge_id, null);
  });
});

describe('3) Premiazione e adozione fuori-menu', () => {
  it('la variante più apprezzata vince, diventa fuori-menu e l’autore riceve il badge', () => {
    const state = buildSeed();
    // aggiungo un concorrente con meno like: vince la seed ugc_2 (86 like)
    createUgc(state, {
      baseRecipeId: 'r_stoccafisso',
      authorId: 'u_votante',
      challengeId: 'ch_2',
      ...VARIANT('Stoccafisso con crema di ceci'),
    });
    const res = closeChallenge(state, 'ch_2');
    assert.equal(res.ok, true);
    assert.equal(res.winner.id, 'ugc_2');
    assert.equal(res.winner.adopted_by_venue, true);

    const recipe = state.recipes.find((r) => r.id === 'r_stoccafisso')!;
    assert.ok(recipe.fuori_menu.includes(res.winner.title), 'la variante entra nel fuori-menu');

    const challenge = state.variationChallenges.find((c) => c.id === 'ch_2')!;
    assert.equal(challenge.status, 'closed');
    assert.equal(challenge.winner_ugc_id, 'ugc_2');

    const badge = state.badges.find((b) => b.user_id === 'u_chef' && b.code === 'CHALLENGE_WINNER');
    assert.ok(badge, 'badge Migliore Variante emesso');
    assert.equal(badge!.metadata_json.challenge_id, 'ch_2');
  });

  it('la struttura può forzare una vincitrice tra i partecipanti', () => {
    const state = buildSeed();
    const mine = createUgc(state, {
      baseRecipeId: 'r_stoccafisso',
      authorId: 'u_ambasciatore',
      challengeId: 'ch_2',
      ...VARIANT('Stoccafisso affumicato al ginepro'),
    });
    const res = closeChallenge(state, 'ch_2', mine.variation!.id);
    assert.equal(res.ok, true);
    assert.equal(res.winner.id, mine.variation!.id);
    assert.equal(mine.variation!.adopted_by_venue, true);
  });

  it('non si chiude una sfida già chiusa né una sfida senza partecipanti', () => {
    const state = buildSeed();
    const again = closeChallenge(state, 'ch_3');
    assert.equal(again.ok, false);
    assert.match(again.reason ?? '', /già chiusa/);

    const created = createChallenge(state, {
      venueId: 'v_treia',
      recipeId: 'r_cacciannanz',
      title: 'Sfida senza candidati',
      brief: '',
      deadline: '2026-06-30',
      actorId: 'u_ristoratore',
    });
    const empty = closeChallenge(state, created.challenge!.id);
    assert.equal(empty.ok, false);
    assert.match(empty.reason ?? '', /nessuna variante/);
  });

  it('la sfida vinta compare nella lista con vincitore e autore', () => {
    const state = buildSeed();
    closeChallenge(state, 'ch_2');
    const row = listChallenges(state).find((c) => c.id === 'ch_2')!;
    assert.equal(row.status, 'closed');
    assert.equal(row.winner?.id, 'ugc_2');
    assert.equal(row.winnerAuthor?.id, 'u_chef');
    assert.ok(row.stats.participants >= 1);
  });
});
