// ── Seed data — 12 ricette identitarie marchigiane (§9), strutture nelle 5
// province, utenti test per ogni livello (incluso Carismatico del Gusto e
// Community Chef), esperienze turistiche, ingredienti per periodo storico.

import type {
  ReferralEdge, DbState, Recipe, TimelineIngredient, User } from './types';
import { signToken, newId } from './domain';

const NOW = '2025-11-01T10:00:00.000Z';

/** Versione dello schema: se cambia, data/db.json viene rigenerato dal seed. */
export const SCHEMA_VERSION = 10;

function user(partial: Partial<User> & Pick<User, 'id' | 'name' | 'email' | 'role'>): User {
  return {
    referral_code: partial.id.replace('u_', '').toUpperCase().slice(0, 6),
    xp_points: 0,
    status_tier: null,
    device_id: `dev_${partial.id}`,
    email_verified: true,
    created_at: NOW,
    ...partial,
  } as User;
}

export function buildSeed(): DbState {
  const users: User[] = [
    user({ id: 'u_admin', name: 'Redazione Marche in Tavola', email: 'admin@marcheintavola.it', role: 'admin', xp_points: 500 }),
    user({ id: 'u_ristoratore', name: 'Chef Marco Bellini', email: 'marco@osteria-bellini.it', role: 'restaurateur', xp_points: 320 }),
    user({ id: 'u_hotel', name: 'Giulia Ferretti', email: 'giulia@hotel-conero.it', role: 'hotel_partner', xp_points: 210 }),
    user({ id: 'u_votante', name: 'Luca Moretti', email: 'luca@example.it', role: 'user', xp_points: 40, status_tier: 'active_voter' }),
    user({ id: 'u_ambasciatore', name: 'Sara Conti', email: 'sara@example.it', role: 'user', xp_points: 260, status_tier: 'taste_ambassador' }),
    user({ id: 'u_mecenate', name: 'Davide Rinaldi', email: 'davide@example.it', role: 'user', xp_points: 480, status_tier: 'territory_patron' }),
    user({ id: 'u_carismatico', name: 'Elena Vitale', email: 'elena@example.it', role: 'user', xp_points: 920, status_tier: 'charismatic_taste' }),
    user({ id: 'u_chef', name: 'Alessandro Greco', email: 'alessandro@example.it', role: 'community_chef', xp_points: 640, status_tier: 'territory_patron' }),
    user({ id: 'u_opinion', name: 'Valentina Ricci', email: 'valentina@guida-gusto.it', role: 'opinion_leader', xp_points: 380 }),
    user({ id: 'u_press', name: 'Paolo Santoro', email: 'paolo@cronaca-marche.it', role: 'press_critic', xp_points: 300 }),
    user({ id: 'u_prochef', name: 'Chef Anna Liberati', email: 'anna@ristorante-liberati.it', role: 'pro_chef', xp_points: 410 }),
  ];

  // Amici validati per i tier seed
  const extraUsers: User[] = [];
  const mk = (id: string, name: string, role: User['role'] = 'user') => {
    const u = user({ id, name, email: `${id}@example.it`, role });
    extraUsers.push(u);
    return u;
  };
  // u_ambasciatore: 5 diretti
  for (let i = 1; i <= 5; i++) mk(`u_a_f${i}`, `Amico Ambasciatore ${i}`);
  // u_mecenate: 10 diretti
  for (let i = 1; i <= 10; i++) mk(`u_m_f${i}`, `Amico Mecenate ${i}`);
  // u_carismatico: 4 diretti, di cui 2 con amici di 2° livello (tot ≥3) + 1 opinion leader diretto
  mk('u_c_f1', 'Amico Carismatico 1');
  mk('u_c_f2', 'Amico Carismatico 2');
  mk('u_c_f3', 'Amico Carismatico 3');
  mk('u_c_f4', 'Amico Carismatico 4');
  mk('u_c_g1', 'Amico di 2° Livello A');
  mk('u_c_g2', 'Amico di 2° Livello B');
  mk('u_c_g3', 'Amico di 2° Livello C');
  // u_chef: 6 diretti (community chef con rete attiva)
  for (let i = 1; i <= 6; i++) mk(`u_h_f${i}`, `Amico Chef ${i}`);

  mk('u_conv_1', 'Paolo in presenza');
  mk('u_claim_1', 'Giulia al tavolo');
  mk('u_pend_1', 'Marco in attesa di voto');
  mk('u_pend_2', 'Chiara in attesa di voto');
  mk('u_v_f1', 'Amico diretto di Luca');
  mk('u_v_g1', 'Amico di 2° livello di Luca');

  const allUsers = [...users, ...extraUsers];
  const byId = new Map(allUsers.map((u) => [u.id, u]));

  const edge = (
    referrer: string,
    referred: string,
    depth: 1 | 2,
    invited_role: User['role'] | null = null,
    status: 'pending' | 'validated' = 'validated',
    createdAt: string = NOW,
    campaignId: string | null = null,
    experimentVariant: ReferralEdge['experiment_variant'] = null,
  ) => ({
    id: newId('edge'),
    referrer_id: referrer,
    referred_id: referred,
    depth_level: depth as 1 | 2,
    invited_role,
    status,
    impact_weight: status === 'validated' ? (depth === 1 ? 1 : 0.5) : 0,
    token: signToken({ kind: 'referral', referrer_id: referrer, referred_id: referred }),
    created_at: createdAt,
    validated_at: status === 'validated' ? createdAt : null,
    validation_source: status === 'validated' ? ('vote' as const) : null,
    method: 'link' as ReferralEdge['method'],
    claim_confirmed_at: null,
    claim_confirmed_by: null,
    converted_at: null as string | null,
    attributed_venue_id: null as string | null,
    campaign_id: campaignId,
    experiment_variant: experimentVariant,
  });

  // MF-07: campagne con codice dedicato, budget sconti e cap premi.
  const campaigns: DbState['campaigns'] = [
    {
      id: 'cmp_teatro', code: 'TEATR0', name: 'Spettacolo: La Notte dei Calcioni',
      kind: 'show', referrer_user_id: 'u_ambasciatore', venue_id: 'v_bellini',
      starts_at: '2025-10-01T00:00:00.000Z', ends_at: '2027-06-30T23:59:59.000Z',
      budget_eur: 600, reward_cap: 40, status: 'active', created_at: NOW,
      experiment: null,
    },
    {
      id: 'cmp_festival', code: 'FESTA1', name: 'Festival del Verdicchio di Treia',
      kind: 'festival', referrer_user_id: 'u_chef', venue_id: 'v_treia',
      starts_at: '2025-09-15T00:00:00.000Z', ends_at: '2027-09-15T23:59:59.000Z',
      budget_eur: 1200, reward_cap: 80, status: 'active', created_at: NOW,
      // MF-12: esperimento A/B in corso — split 50/50, metrica = validazione inviti.
      experiment: {
        id: 'exp_festival_ab',
        status: 'running',
        split_b_pct: 50,
        primary_metric: 'conversion_rate',
        sample_goal: 30,
        variants: {
          A: { key: 'A', label: 'Controllo', headline: 'Entra nel concorso, vota le ricette delle Marche e sblocca il premio di benvenuto.', welcome_pct: 10 },
          B: { key: 'B', label: 'Premio maggiorato', headline: 'Il tuo invito vale subito: vota una ricetta e ricevi il premio di benvenuto maggiorato al 15%.', welcome_pct: 15 },
        },
        started_at: '2025-11-05T09:00:00.000Z',
        updated_at: '2025-11-05T09:00:00.000Z',
        ended_at: null,
        winner: null,
      },
    },
    {
      id: 'cmp_ancillare', code: 'EVENT0', name: 'Evento ancillare: showcooking al mercato',
      kind: 'ancillary_event', referrer_user_id: 'u_votante', venue_id: 'v_conero',
      starts_at: '2025-10-10T00:00:00.000Z', ends_at: '2027-03-31T23:59:59.000Z',
      budget_eur: 300, reward_cap: 25, status: 'active', created_at: NOW,
      experiment: null,
    },
    {
      id: 'cmp_cantine', code: 'CANT1N', name: 'Esperienza cantine: Verdicchio in cantina',
      kind: 'winery', referrer_user_id: 'u_mecenate', venue_id: 'v_campofilone',
      starts_at: '2025-11-01T00:00:00.000Z', ends_at: '2027-11-01T23:59:59.000Z',
      budget_eur: 900, reward_cap: 60, status: 'active', created_at: NOW,
      experiment: null,
    },
    {
      id: 'cmp_hotel', code: 'A1BERG', name: 'Esperienza hotel partner: weekend nel Piceno',
      kind: 'hotel_partner', referrer_user_id: 'u_carismatico', venue_id: 'v_offida',
      starts_at: '2025-10-20T00:00:00.000Z', ends_at: '2027-05-31T23:59:59.000Z',
      budget_eur: 1500, reward_cap: 50, status: 'active', created_at: NOW,
      experiment: null,
    },
  ];

  const referralEdges = [
    ...[1, 2, 3, 4, 5].map((i) => edge('u_ambasciatore', `u_a_f${i}`, 1, null, 'validated', NOW, i <= 2 ? 'cmp_teatro' : null)),
    ...Array.from({ length: 10 }, (_, i) => edge('u_mecenate', `u_m_f${i + 1}`, 1)),
    edge('u_carismatico', 'u_c_f1', 1),
    edge('u_carismatico', 'u_c_f2', 1),
    edge('u_carismatico', 'u_c_f3', 1, null, 'validated', NOW, 'cmp_hotel'),
    edge('u_carismatico', 'u_c_f4', 1),
    edge('u_carismatico', 'u_opinion', 1, 'opinion_leader'), // VIP portato nel concorso → Talent Scout
    edge('u_c_f1', 'u_c_g1', 2),
    edge('u_c_f1', 'u_c_g2', 2),
    edge('u_c_f2', 'u_c_g3', 2),
    ...Array.from({ length: 6 }, (_, i) =>
      edge(
        'u_chef',
        `u_h_f${i + 1}`,
        1,
        null,
        'validated',
        NOW,
        i < 3 ? 'cmp_festival' : null,
        // MF-12: varianti assegnate in modo stabile nel seed dell'esperimento.
        i < 3 ? (i % 2 === 0 ? 'A' : 'B') : null,
      ),
    ),
    edge('u_votante', 'u_a_f1', 1), // rete incrociata leggera
    // Tracciabilità completa: inviti in attesa di validazione (l'invitato non ha
    // ancora votato/pubblicato) e propagazione di 2° livello già verificata.
    edge('u_votante', 'u_v_f1', 1, null, 'validated', '2025-10-02T09:12:00.000Z'),
    edge('u_votante', 'u_pend_1', 1, null, 'pending', '2025-10-28T18:40:00.000Z', 'cmp_ancillare'),
    edge('u_v_f1', 'u_v_g1', 2, null, 'validated', '2025-10-19T11:05:00.000Z'),
    edge('u_ambasciatore', 'u_pend_2', 1, null, 'pending', '2025-10-30T08:15:00.000Z'),
    // MF-04: prenotazione attribuita al referrer (fatturato tracciato)
    edge('u_chef', 'u_conv_1', 1, null, 'validated', NOW, 'cmp_festival'),
    // MF-02: claim in presenza in attesa di conferma del referrer
    edge('u_ambasciatore', 'u_claim_1', 1, null, 'pending', '2025-11-02T19:30:00.000Z'),
  ];

  const convEdge = referralEdges.find((e) => e.referred_id === 'u_conv_1')!;
  convEdge.converted_at = '2025-11-03T12:20:00.000Z';
  convEdge.method = 'staff' as const;
  const claimEdge = referralEdges.find((e) => e.referred_id === 'u_claim_1')!;
  claimEdge.method = 'claim' as const;

  const venues = [
    { id: 'v_bellini', owner_user_id: 'u_ristoratore', name: 'Osteria Bellini', type: 'restaurant' as const, province: 'AN' as const, town: 'Ancona', visibility_score: 82, description: 'Cucina di mare e di terra della Riviera del Conero, stoccafisso e Verdicchio.' },
    { id: 'v_conero', owner_user_id: 'u_hotel', name: 'Hotel Conero Blu', type: 'hotel' as const, province: 'AN' as const, town: 'Sirolo', visibility_score: 74, description: 'Hotel vista mare con ristorante stagionale e pacchetti esperienziali.' },
    { id: 'v_treia', owner_user_id: 'u_ristoratore', name: 'Trattoria del Borgo', type: 'restaurant' as const, province: 'MC' as const, town: 'Treia', visibility_score: 68, description: 'Trattoria storica nel borgo di Treia, calcioni e cacciannanz.' },
    { id: 'v_urbino', owner_user_id: 'u_prochef', name: 'Ristorante Liberati', type: 'restaurant' as const, province: 'PU' as const, town: 'Urbino', visibility_score: 79, description: 'Alta cucina rinascimentale tra tartufo nero e Casciotta d\u2019Urbino DOP.' },
    { id: 'v_campofilone', owner_user_id: 'u_ristoratore', name: 'Agriturismo La Macchia', type: 'agriturismo' as const, province: 'FM' as const, town: 'Campofilone', visibility_score: 61, description: 'Agriturismo tra i filari, maccheroncini IGP e ragù di Marchigiana.' },
    { id: 'v_offida', owner_user_id: 'u_hotel', name: 'Relais Offida', type: 'hotel' as const, province: 'AP' as const, town: 'Offida', visibility_score: 66, description: 'Relais nel cuore di Offida, chichì ripieno e frustingo piceno.' },
  ];

  // Modello admin/utenti: appartenenze esplicite alle strutture (owner, manager, staff).
  const venueMemberships: DbState['venueMemberships'] = [
    ...venues.map((v) => ({
      id: `mem_${v.id}_owner`,
      user_id: v.owner_user_id,
      venue_id: v.id,
      role: 'owner' as const,
      granted_at: NOW,
    })),
    {
      // esempio operativo: una votante lavora al tavolo dell'Osteria Bellini
      id: 'mem_v_bellini_staff',
      user_id: 'u_votante',
      venue_id: 'v_bellini',
      role: 'staff' as const,
      granted_at: NOW,
    },
    {
      // esempio manager: il Community Chef gestisce il Menu Lab dell'agriturismo
      id: 'mem_v_campofilone_manager',
      user_id: 'u_chef',
      venue_id: 'v_campofilone',
      role: 'manager' as const,
      granted_at: NOW,
    },
  ];

  const recipes: Recipe[] = [
    {
      id: 'r_calcioni', venue_id: 'v_treia', title: 'Calcioni di Treia', province_origin: 'MC' as const, origin_town: 'Treia',
      mode: 'contest' as const,
      story: 'Ravioli al forno dal confine storico tra dolce e salato: la sfoglia sottile racchiude un ripieno di pecorino stagionato marchigiano, uova, zucchero e scorza di limone. A Treia si servono caldi, spolverati di zucchero a velo, come rito delle feste patronali.',
      ingredients: [
        { name: 'Pecorino stagionato marchigiano', producer: 'Caseificio dei Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: '300 g' },
        { name: 'Uova fresche', producer: 'Azienda agricola Montelupone', certification: 'Locale' as const, province: 'MC' as const, quantity: '3' },
        { name: 'Scorza di limone', producer: 'Agrumeto Valdaso', certification: 'Locale' as const, province: 'FM' as const, quantity: '1' },
        { name: 'Farina 00', producer: 'Molino Jesi', certification: 'Locale' as const, province: 'AN' as const, quantity: '400 g' },
      ],
      techniques: ['Sfoglatura a mano', 'Cottura al forno'],
      allergens: ['Glutine', 'Uovo', 'Latte'],
      fuori_menu: [],
    },
    {
      id: 'r_cacciannanz', venue_id: 'v_treia', title: 'Cacciannanz con Sfrizzoli', province_origin: 'MC' as const, origin_town: 'Valle del Potenza',
      mode: 'contest' as const,
      story: 'Focaccia contadina lievitata cotta sulla pietra del forno a legna, condita con ciccioli di maiale (sfrizzoli), cipolla e rosmarino. Il nome racconta il pane dei cacciatori, mangiato caldo nei boschi della Valle del Potenza.',
      ingredients: [
        { name: 'Sfrizzoli di maiale', producer: 'Salumificio Piceno', certification: 'Locale' as const, province: 'AP' as const, quantity: '200 g' },
        { name: 'Cipolla ramata', producer: 'Orto Valle del Potenza', certification: 'Locale' as const, province: 'MC' as const, quantity: '2' },
        { name: 'Rosmarino', producer: 'Erbe Officinali Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: 'q.b.' },
        { name: 'Farina di grano tenero', producer: 'Molino Jesi', certification: 'Locale' as const, province: 'AN' as const, quantity: '500 g' },
      ],
      techniques: ['Lievitazione lenta', 'Cottura su pietra'],
      allergens: ['Glutine'],
      fuori_menu: [],
    },
    {
      id: 'r_tacconi', venue_id: 'v_urbino', title: 'Tacconi con Fave e Guanciale', province_origin: 'PU' as const, origin_town: 'Val Metauro',
      mode: 'contest' as const,
      story: 'Maltagliati ruvidi impastati con farina di fave e grano duro, conditi con guanciale stagionato e pecorino. Piatto povero della Val Metauro, dove la fave era la proteina dei contadini e il guanciale il premio della domenica.',
      ingredients: [
        { name: 'Farina di fave', producer: 'Azienda agricola Val Metauro', certification: 'Locale' as const, province: 'PU' as const, quantity: '150 g' },
        { name: 'Guanciale stagionato', producer: 'Salumificio Piceno', certification: 'Locale' as const, province: 'AP' as const, quantity: '120 g' },
        { name: 'Pecorino', producer: 'Caseificio dei Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: '60 g' },
        { name: 'Semola di grano duro', producer: 'Molino Jesi', certification: 'Locale' as const, province: 'AN' as const, quantity: '350 g' },
      ],
      techniques: ['Impasto a mano', 'Condimento in padella'],
      allergens: ['Glutine'],
      fuori_menu: [],
    },
    {
      id: 'r_passatelli', venue_id: 'v_urbino', title: 'Passatelli Asciutti al Tartufo Nero', province_origin: 'PU' as const, origin_town: 'Urbino / Acqualagna',
      mode: 'contest' as const,
      story: 'Versione asciutta della pasta di pangrattato, Parmigiano e Casciotta d\u2019Urbino DOP, mantecata con tartufo nero pregiato dell\u2019Appennino. I passatelli nascono in brodo, ma asciutti con il tartufo diventano un piatto da grande cucina.',
      ingredients: [
        { name: 'Tartufo nero pregiato', producer: 'Tartufaie di Acqualagna', certification: 'Locale' as const, province: 'PU' as const, quantity: '30 g' },
        { name: 'Casciotta d\u2019Urbino DOP', producer: 'Caseificio Urbino', certification: 'DOP' as const, province: 'PU' as const, quantity: '150 g' },
        { name: 'Pangrattato', producer: 'Forno Storico Urbino', certification: 'Locale' as const, province: 'PU' as const, quantity: '200 g' },
        { name: 'Uova', producer: 'Azienda agricola Montelupone', certification: 'Locale' as const, province: 'MC' as const, quantity: '4' },
      ],
      techniques: ['Passatelli a mano', 'Mantecatura a freddo'],
      allergens: ['Glutine', 'Uovo', 'Latte'],
      fuori_menu: [],
    },
    {
      id: 'r_pincinelle', venue_id: 'v_bellini', title: 'Pincinelle al Sugo di Papera', province_origin: 'AN' as const, origin_town: 'Vallesina / Jesi',
      mode: 'contest' as const,
      story: 'Cordoncini di pasta acqua e farina tirati a mano, conditi con ragù bianco o rosato di papera muta ruspante sfumata al Verdicchio dei Castelli di Jesi DOCG. La papera era la carne delle feste nella Vallesina.',
      ingredients: [
        { name: 'Papera muta ruspante', producer: 'Allevamento Vallesina', certification: 'Locale' as const, province: 'AN' as const, quantity: '800 g' },
        { name: 'Verdicchio dei Castelli di Jesi DOCG', producer: 'Cantina Jesi', certification: 'DOCG' as const, province: 'AN' as const, quantity: '200 ml' },
        { name: 'Farina 00', producer: 'Molino Jesi', certification: 'Locale' as const, province: 'AN' as const, quantity: '400 g' },
        { name: 'Pomodoro', producer: 'Orto Valle del Potenza', certification: 'Locale' as const, province: 'MC' as const, quantity: '300 g' },
      ],
      techniques: ['Sfoglatura a mano', 'Ragù lento sfumato'],
      allergens: ['Glutine'],
      fuori_menu: [],
    },
    {
      id: 'r_stoccafisso', venue_id: 'v_bellini', title: 'Stoccafisso all\u2019Anconetana', province_origin: 'AN' as const, origin_town: 'Riviera del Conero',
      mode: 'contest' as const,
      story: 'Stoccafisso ragno cotto lentamente senza mai essere mescolato, con patate, olive nere, acciughe, pomodorini, sedano, olio EVO e Rosso Conero. Il piatto dei marinai di Ancona, arrivato con le navi norvegesi e diventato rito del Natale.',
      ingredients: [
        { name: 'Stoccafisso ragno', producer: 'Pesca Ancona', certification: 'Locale' as const, province: 'AN' as const, quantity: '600 g' },
        { name: 'Olive nere', producer: 'Frantoio Conero', certification: 'Locale' as const, province: 'AN' as const, quantity: '80 g' },
        { name: 'Acciughe', producer: 'Pesca Ancona', certification: 'Locale' as const, province: 'AN' as const, quantity: '4 filetti' },
        { name: 'Rosso Conero DOCG', producer: 'Cantina Conero', certification: 'DOCG' as const, province: 'AN' as const, quantity: '150 ml' },
        { name: 'Olio EVO', producer: 'Frantoio Conero', certification: 'Locale' as const, province: 'AN' as const, quantity: 'q.b.' },
      ],
      techniques: ['Cottura lenta senza mescolare', 'Brasatura in umido'],
      allergens: ['Pesce'],
      fuori_menu: [],
    },
    {
      id: 'r_coniglio', venue_id: 'v_urbino', title: 'Coniglio in Porchetta alla Marchigiana', province_origin: 'AN' as const, origin_town: 'Ancona / Pesaro-Urbino',
      mode: 'contest' as const,
      story: 'Coniglio disossato farcito con finocchietto selvatico, lardo o guanciale, aglio e fegatini, arrostito lentamente. La porchetta di coniglio è la risposta marchigiana alla porchetta di maiale: profumo di finocchietto e crosta dorata.',
      ingredients: [
        { name: 'Coniglio intero', producer: 'Allevamento Appennino', certification: 'Locale' as const, province: 'PU' as const, quantity: '1,2 kg' },
        { name: 'Finocchietto selvatico', producer: 'Erbe Officinali Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: 'q.b.' },
        { name: 'Guanciale', producer: 'Salumificio Piceno', certification: 'Locale' as const, province: 'AP' as const, quantity: '100 g' },
        { name: 'Aglio', producer: 'Orto Valle del Potenza', certification: 'Locale' as const, province: 'MC' as const, quantity: '2 spicchi' },
      ],
      techniques: ['Disosso e farcitura', 'Arrostimento lento'],
      allergens: [],
      fuori_menu: [],
    },
    {
      id: 'r_maccheroncini', venue_id: 'v_campofilone', title: 'Maccheroncini di Campofilone IGP', province_origin: 'FM' as const, origin_town: 'Campofilone',
      mode: 'contest' as const,
      story: 'Fili sottilissimi di pasta all\u2019uovo lavorati con soli tuorli, conditi con ragù bianco di vitellone Marchigiana IGP. A Campofilone la sfoglia si tira con il mattarello fino a diventare velo, poi si taglia in fili di un millimetro.',
      ingredients: [
        { name: 'Vitellone Marchigiana IGP', producer: 'Allevamento Appennino Centrale', certification: 'IGP' as const, province: 'FM' as const, quantity: '500 g' },
        { name: 'Tuorli d\u2019uovo', producer: 'Azienda agricola Montelupone', certification: 'Locale' as const, province: 'MC' as const, quantity: '8' },
        { name: 'Semola di grano duro', producer: 'Molino Jesi', certification: 'Locale' as const, province: 'AN' as const, quantity: '400 g' },
        { name: 'Pecorino', producer: 'Caseificio dei Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: '50 g' },
      ],
      techniques: ['Sfoglatura a velo', 'Ragù bianco lento'],
      allergens: ['Glutine', 'Uovo', 'Latte'],
      fuori_menu: [],
    },
    {
      id: 'r_cargiu', venue_id: 'v_campofilone', title: 'Cargiù Fermani alla Maggiorana', province_origin: 'FM' as const, origin_town: 'Valdaso',
      mode: 'menu_lab' as const,
      story: 'Ravioli mezzaluna ripieni di ricotta fresca di pecora, maggiorana fresca dell\u2019orto, uova e formaggio stagionato. In fase Menu Lab: testiamo la variante con ricotta di pecora dei Sibillini e maggiorana raccolta all\u2019alba.',
      ingredients: [
        { name: 'Ricotta fresca di pecora', producer: 'Caseificio dei Sibillini', certification: 'Locale' as const, province: 'FM' as const, quantity: '300 g' },
        { name: 'Maggiorana fresca', producer: 'Orto Valdaso', certification: 'Locale' as const, province: 'FM' as const, quantity: 'q.b.' },
        { name: 'Uova', producer: 'Azienda agricola Montelupone', certification: 'Locale' as const, province: 'MC' as const, quantity: '2' },
        { name: 'Pecorino stagionato', producer: 'Caseificio dei Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: '60 g' },
      ],
      techniques: ['Formatura mezzaluna', 'Bollitura breve'],
      allergens: ['Glutine', 'Uovo', 'Latte'],
      fuori_menu: [],
    },
    {
      id: 'r_chichi', venue_id: 'v_offida', title: 'Chichì Ripieno di Offida', province_origin: 'AP' as const, origin_town: 'Offida',
      mode: 'contest' as const,
      story: 'Focaccia storica farcita con tonno, capperi, olive tenera ascolana DOP, alici e peperoni. Il chichì è il pranzo dei pescatori di Offida: pane, pesce e olive, tutto ciò che il mare e la collina offrono.',
      ingredients: [
        { name: 'Olive tenera ascolana DOP', producer: 'Frantoio Piceno', certification: 'DOP' as const, province: 'AP' as const, quantity: '100 g' },
        { name: 'Tonno', producer: 'Pesca Adriatico', certification: 'Locale' as const, province: 'AP' as const, quantity: '150 g' },
        { name: 'Capperi', producer: 'Orto Valdaso', certification: 'Locale' as const, province: 'FM' as const, quantity: '30 g' },
        { name: 'Alici', producer: 'Pesca Adriatico', certification: 'Locale' as const, province: 'AP' as const, quantity: '4 filetti' },
        { name: 'Peperoni', producer: 'Orto Valle del Potenza', certification: 'Locale' as const, province: 'MC' as const, quantity: '2' },
      ],
      techniques: ['Focaccia farcita', 'Cottura al forno'],
      allergens: ['Glutine', 'Pesce'],
      fuori_menu: [],
    },
    {
      id: 'r_frustingo', venue_id: 'v_offida', title: 'Frustingo Piceno', province_origin: 'AP' as const, origin_town: 'Offida / Fermo',
      mode: 'contest' as const,
      story: 'Dolce antico di origine picena a base di fichi secchi, mosto cotto (sapa), noci, mandorle, uvetta, cioccolato fondente e agrumi. Si prepara per Natale e si conserva per settimane: ogni famiglia ha la sua dose di anice e mistrà.',
      ingredients: [
        { name: 'Fichi secchi', producer: 'Agrumeto Valdaso', certification: 'Locale' as const, province: 'FM' as const, quantity: '400 g' },
        { name: 'Sapa (mosto cotto)', producer: 'Frantoio Piceno', certification: 'Locale' as const, province: 'AP' as const, quantity: '150 ml' },
        { name: 'Noci e mandorle', producer: 'Frutteto Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: '150 g' },
        { name: 'Cioccolato fondente', producer: 'Cioccolateria Offida', certification: 'Locale' as const, province: 'AP' as const, quantity: '80 g' },
        { name: 'Mistrà', producer: 'Distilleria Picena', certification: 'Locale' as const, province: 'AP' as const, quantity: '50 ml' },
      ],
      techniques: ['Impastamento a mano', 'Cottura lenta'],
      allergens: ['Frutta a guscio'],
      fuori_menu: [],
    },
    {
      id: 'r_lonzino', venue_id: 'v_bellini', title: 'Lonzino di Fico con Pecorino e Sapa', province_origin: 'AN' as const, origin_town: 'Monti Sibillini',
      mode: 'menu_lab' as const,
      story: 'Salume dolce di fichi dottati, mandorle, noci, anice stellato e mistrà (Presidio Slow Food), servito in abbinamento gastronomico con pecorino di montagna e mosto cotto. In fase Menu Lab: testiamo l\u2019abbinamento con il Pecorino dei Sibillini DOP.',
      ingredients: [
        { name: 'Fichi dottati', producer: 'Agrumeto Valdaso', certification: 'Slow Food' as const, province: 'FM' as const, quantity: '500 g' },
        { name: 'Pecorino dei Sibillini DOP', producer: 'Caseificio dei Sibillini', certification: 'DOP' as const, province: 'MC' as const, quantity: '200 g' },
        { name: 'Sapa (mosto cotto)', producer: 'Frantoio Piceno', certification: 'Locale' as const, province: 'AP' as const, quantity: '100 ml' },
        { name: 'Mandorle e noci', producer: 'Frutteto Sibillini', certification: 'Locale' as const, province: 'MC' as const, quantity: '120 g' },
        { name: 'Anice stellato e mistrà', producer: 'Distilleria Picena', certification: 'Locale' as const, province: 'AP' as const, quantity: 'q.b.' },
      ],
      techniques: ['Formatura e stagionatura', 'Affettatura a coltello'],
      allergens: ['Frutta a guscio'],
      fuori_menu: [],
    },
  ];

  // Voti seed (distribuiti per rendere la classifica credibile)
  const votePlan: Array<[string, number]> = [
    ['r_stoccafisso', 42], ['r_maccheroncini', 38], ['r_passatelli', 35], ['r_calcioni', 31],
    ['r_pincinelle', 27], ['r_chichi', 24], ['r_tacconi', 19], ['r_coniglio', 17],
    ['r_cacciannanz', 15], ['r_frustingo', 13], ['r_cargiu', 9], ['r_lonzino', 7],
  ];
  const votes: DbState['votes'] = [];
  // Gli invitati in attesa di validazione non devono avere voti: il loro stato
  // pending è coerente e si sblocca solo con un voto reale (audit trail §4.3).
  const pendingIds = new Set(['u_pend_1', 'u_pend_2']);
  const voterPool = allUsers.filter((u) => !pendingIds.has(u.id));
  let vi = 0;
  for (const [recipeId, n] of votePlan) {
    for (let i = 0; i < n; i++) {
      const voter = voterPool[vi % voterPool.length];
      votes.push({ id: newId('vote'), user_id: voter.id, recipe_id: recipeId, device_id: voter.device_id, created_at: NOW });
      vi++;
    }
  }

  const ugcVariations: DbState['ugcVariations'] = [
    {
      id: 'ugc_1', base_recipe_id: 'r_maccheroncini', author_user_id: 'u_chef',
      title: 'Variante plant-based: ragù di funghi porcini e lenticchie',
      modified_ingredients: [
        { name: 'Funghi porcini dei Sibillini', producer: 'Raccolta Sibillini', certification: 'Locale', province: 'MC', quantity: '300 g' },
        { name: 'Lenticchie di Castelluccio', producer: 'Azienda agricola Montelupone', certification: 'Locale', province: 'MC', quantity: '200 g' },
        { name: 'Tuorli d\u2019uovo', producer: 'Azienda agricola Montelupone', certification: 'Locale', province: 'MC', quantity: '8' },
      ],
      modified_techniques: ['Sfoglatura a velo', 'Ragù vegetale lento'],
      tasting_notes: 'Dolcezza delle lenticchie, profumo di porcino, stessa setosità del ragù bianco.',
      media_urls: [], adopted_by_venue: true, challenge_id: 'ch_3', likes: 128, created_at: NOW,
    },
    {
      id: 'ugc_2', base_recipe_id: 'r_stoccafisso', author_user_id: 'u_chef',
      title: 'Variante senza glutine con patate croccanti al forno',
      modified_ingredients: [
        { name: 'Stoccafisso ragno', producer: 'Pesca Ancona', certification: 'Locale', province: 'AN', quantity: '600 g' },
        { name: 'Patate', producer: 'Orto Valle del Potenza', certification: 'Locale', province: 'MC', quantity: '400 g' },
        { name: 'Olive nere', producer: 'Frantoio Conero', certification: 'Locale', province: 'AN', quantity: '80 g' },
      ],
      modified_techniques: ['Cottura lenta senza mescolare', 'Patate croccanti al forno'],
      tasting_notes: 'Stessa anima marinara, croccantezza in più, zero glutine.',
      media_urls: [], adopted_by_venue: false, challenge_id: 'ch_2', likes: 86, created_at: NOW,
    },
    {
      id: 'ugc_3', base_recipe_id: 'r_calcioni', author_user_id: 'u_ambasciatore',
      title: 'Variante contemporanea: calcioni con pecorino e scorza candita',
      modified_ingredients: [
        { name: 'Pecorino stagionato marchigiano', producer: 'Caseificio dei Sibillini', certification: 'Locale', province: 'MC', quantity: '300 g' },
        { name: 'Scorza di limone candita', producer: 'Agrumeto Valdaso', certification: 'Locale', province: 'FM', quantity: '40 g' },
      ],
      modified_techniques: ['Sfoglatura a mano', 'Cottura al forno'],
      tasting_notes: 'Il confine dolce-salato si sposta verso l\u2019agrumato.',
      media_urls: [], adopted_by_venue: false, challenge_id: 'ch_1', likes: 54, created_at: NOW,
    },
  ];

  const evaluations: DbState['evaluations'] = [
    {
      id: 'ev_1', recipe_id: 'r_stoccafisso', evaluator_id: 'u_opinion',
      criteria: { territorial: 95, raw_materials: 92, technique: 88, balance: 90, innovation: 78 },
      weighted_score: 90, note: 'Esemplare per aderenza territoriale e tecnica di cottura senza mescolare.', created_at: NOW,
    },
    {
      id: 'ev_2', recipe_id: 'r_maccheroncini', evaluator_id: 'u_prochef',
      criteria: { territorial: 93, raw_materials: 90, technique: 94, balance: 89, innovation: 72 },
      weighted_score: 89, note: 'Sfoglatura a velo impeccabile, ragù bianco in equilibrio perfetto.', created_at: NOW,
    },
    {
      id: 'ev_3', recipe_id: 'r_passatelli', evaluator_id: 'u_opinion',
      criteria: { territorial: 90, raw_materials: 94, technique: 90, balance: 92, innovation: 84 },
      weighted_score: 90, note: 'La versione asciutta con tartufo nero è una reinterpretazione da grande cucina.', created_at: NOW,
    },
  ];

  // MF-05: scadenze esplicite (90 gg sconto, 180 gg pernottamento) e consumo al checkout.
  const EXP_SOON = '2027-06-30T23:59:59.000Z';
  const vouchers: DbState['vouchers'] = [
    {
      id: 'vou_1', user_id: 'u_ambasciatore', venue_id: null, reward_type: 'discount_20_percent',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_1' }), status: 'issued', issued_at: NOW, redeemed_at: null,
      expires_at: EXP_SOON, used_on_booking_id: null, value_pct: 20, campaign_id: null, experiment_variant: null,
    },
    {
      id: 'vou_2', user_id: 'u_mecenate', venue_id: null, reward_type: 'discount_20_percent',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_2' }), status: 'issued', issued_at: NOW, redeemed_at: null,
      expires_at: EXP_SOON, used_on_booking_id: null, value_pct: 20, campaign_id: null, experiment_variant: null,
    },
    {
      id: 'vou_3', user_id: 'u_mecenate', venue_id: null, reward_type: 'free_overnight_stay',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_3' }), status: 'issued', issued_at: NOW, redeemed_at: null,
      expires_at: '2027-12-31T23:59:59.000Z', used_on_booking_id: null, value_pct: 100, campaign_id: null, experiment_variant: null,
    },
    {
      id: 'vou_4', user_id: 'u_carismatico', venue_id: null, reward_type: 'discount_20_percent',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_4' }), status: 'issued', issued_at: NOW, redeemed_at: null,
      expires_at: EXP_SOON, used_on_booking_id: null, value_pct: 20, campaign_id: null, experiment_variant: null,
    },
    {
      id: 'vou_5', user_id: 'u_carismatico', venue_id: null, reward_type: 'free_overnight_stay',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_5' }), status: 'issued', issued_at: NOW, redeemed_at: null,
      expires_at: '2027-12-31T23:59:59.000Z', used_on_booking_id: null, value_pct: 100, campaign_id: null, experiment_variant: null,
    },
    {
      // esempio di premio scaduto: non riutilizzabile, resta nel portafoglio per audit
      id: 'vou_6', user_id: 'u_mecenate', venue_id: null, reward_type: 'free_overnight_stay',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_6' }), status: 'expired', issued_at: '2024-11-01T10:00:00.000Z', redeemed_at: null,
      expires_at: '2025-05-01T10:00:00.000Z', used_on_booking_id: null, value_pct: 100, campaign_id: null, experiment_variant: null,
    },
    {
      // MF-07: premio di benvenuto finanziato dalla campagna spettacolo
      id: 'vou_7', user_id: 'u_a_f1', venue_id: 'v_bellini', reward_type: 'welcome_10_percent',
      qr_token: signToken({ kind: 'voucher', voucher_id: 'vou_7' }), status: 'issued', issued_at: NOW, redeemed_at: null,
      expires_at: '2026-12-31T23:59:59.000Z', used_on_booking_id: null, value_pct: 10, campaign_id: 'cmp_teatro',
      experiment_variant: null,
    },
  ];

  const cert = (badge_id: string, user_id: string, code: string) =>
    signToken({ kind: 'verifiable_certificate', badge_id, user_id, code });

  const badges: DbState['badges'] = [
    { id: 'b_1', user_id: 'u_votante', type: 'badge', code: 'VOTANTE_ATTIVO', label: 'Votante Attivo', metadata_json: {}, verification_hash: cert('b_1', 'u_votante', 'VOTANTE_ATTIVO'), issued_at: NOW },
    { id: 'b_2', user_id: 'u_ambasciatore', type: 'badge', code: 'AMBASCIATORE_GUSTO', label: 'Ambasciatore del Gusto', metadata_json: { direct: 5 }, verification_hash: cert('b_2', 'u_ambasciatore', 'AMBASCIATORE_GUSTO'), issued_at: NOW },
    { id: 'b_3', user_id: 'u_mecenate', type: 'badge', code: 'MECENATE_TERRITORIO', label: 'Mecenate del Territorio', metadata_json: { direct: 10 }, verification_hash: cert('b_3', 'u_mecenate', 'MECENATE_TERRITORIO'), issued_at: NOW },
    { id: 'b_4', user_id: 'u_carismatico', type: 'badge', code: 'CARISMATICO_GUSTO', label: 'Carismatico del Gusto', metadata_json: { depth2: 3, vip: true }, verification_hash: cert('b_4', 'u_carismatico', 'CARISMATICO_GUSTO'), issued_at: NOW },
    { id: 'b_5', user_id: 'u_carismatico', type: 'impact_distinction', code: 'TALENT_SCOUT', label: 'Scopritore di Talenti', metadata_json: { vip_user_id: 'u_opinion' }, verification_hash: cert('b_5', 'u_carismatico', 'TALENT_SCOUT'), issued_at: NOW },
    { id: 'b_6', user_id: 'u_carismatico', type: 'impact_distinction', code: 'EFFETTO_DOMINO', label: 'Effetto Domino', metadata_json: { depth2: 3 }, verification_hash: cert('b_6', 'u_carismatico', 'EFFETTO_DOMINO'), issued_at: NOW },
    { id: 'b_7', user_id: 'u_chef', type: 'badge', code: 'COMMUNITY_CHEF', label: 'Community Chef', metadata_json: { variations: 2 }, verification_hash: cert('b_7', 'u_chef', 'COMMUNITY_CHEF'), issued_at: NOW },
    { id: 'b_8', user_id: 'u_chef', type: 'verifiable_certificate', code: 'CERT_CHEF_001', label: 'Certificato Community Chef', metadata_json: { variations: 2, adopted: 1 }, verification_hash: cert('b_8', 'u_chef', 'CERT_CHEF_001'), issued_at: NOW },
  ];

  const experiences: DbState['experiences'] = [
    { id: 'exp_1', venue_id: 'v_bellini', title: 'Cooking Class: Stoccafisso all\u2019Anconetana', category: 1, linked_recipe_ids: ['r_stoccafisso'], price_eur: 45, description: 'Laboratorio pratico in osteria: la cottura lenta senza mescolare, passo passo.', capacity: 12, booked: 7 },
    { id: 'exp_2', venue_id: 'v_urbino', title: 'Tour della Filiera: Tartufaie di Acqualagna', category: 2, linked_recipe_ids: ['r_passatelli'], price_eur: 60, description: 'Visita guidata alle tartufaie con degustazione di Casciotta d\u2019Urbino DOP.', capacity: 20, booked: 14 },
    { id: 'exp_3', venue_id: 'v_conero', title: 'Weekend Esperienziale: Dalla Ricetta al Borgo', category: 3, linked_recipe_ids: ['r_stoccafisso', 'r_pincinelle'], price_eur: 180, description: 'Pacchetto Hotel a Sirolo + cena degustazione. Ideale per riscattare Sconto 20% e Pernottamento Gratuito.', capacity: 30, booked: 11 },
    { id: 'exp_4', venue_id: 'v_campofilone', title: 'Itinerario Inter-Provinciale: Pasta e Marchigiana', category: 4, linked_recipe_ids: ['r_maccheroncini', 'r_cargiu'], price_eur: 95, description: 'Percorso multi-tappa Campofilone → Valdaso → Sibillini, generato dalle ricette votate.', capacity: 15, booked: 6 },
    { id: 'exp_5', venue_id: 'v_offida', title: 'Sagra del Chichì e Showcooking Piceno', category: 5, linked_recipe_ids: ['r_chichi', 'r_frustingo'], price_eur: 25, description: 'Evento dal vivo con accredito VIP per Carismatici del Gusto e Community Chef.', capacity: 200, booked: 87 },
  ];

  // Prenotazioni evento + accrediti: tutto parte dalla prenotazione.
  const experienceBookings: DbState['experienceBookings'] = [
    {
      id: 'bk_1', user_id: 'u_chef', experience_id: 'exp_5', seats: 2,
      status: 'booked', created_at: '2025-10-27T09:00:00.000Z',
      referral_edge_id: null, attributed_referrer_id: null, amount_eur: 50,
    },
    {
      id: 'bk_2', user_id: 'u_carismatico', experience_id: 'exp_5', seats: 2,
      status: 'booked', created_at: '2025-10-27T09:05:00.000Z',
      referral_edge_id: null, attributed_referrer_id: null, amount_eur: 50,
    },
    {
      id: 'bk_3', user_id: 'u_ambasciatore', experience_id: 'exp_1', seats: 2,
      status: 'booked', created_at: '2025-10-29T16:40:00.000Z',
      referral_edge_id: null, attributed_referrer_id: null, amount_eur: 90,
    },
    {
      // MF-04: prenotazione attribuita al referral (u_chef → u_conv_1)
      id: 'bk_4', user_id: 'u_conv_1', experience_id: 'exp_4', seats: 1,
      status: 'booked', created_at: '2025-11-03T12:20:00.000Z',
      referral_edge_id: convEdge.id, attributed_referrer_id: 'u_chef', amount_eur: 95,
    },
  ];

  const accreditations: DbState['accreditations'] = [
    {
      id: 'acc_1', user_id: 'u_chef', experience_id: 'exp_5', booking_id: 'bk_1',
      type: 'showcooking', status: 'issued',
      payment_method: 'onsite', payment_status: 'due',
      price_eur: 50, discount_eur: 0, amount_eur: 50,
      qr_token: signToken({ kind: 'event_accreditation', accreditation_id: 'acc_1' }),
      created_at: '2025-10-27T09:00:00.000Z', confirmed_at: null, paid_at: null,
    },
    {
      id: 'acc_2', user_id: 'u_carismatico', experience_id: 'exp_5', booking_id: 'bk_2',
      type: 'vip_guest', status: 'confirmed',
      payment_method: 'online', payment_status: 'paid',
      price_eur: 50, discount_eur: 0, amount_eur: 50,
      qr_token: signToken({ kind: 'event_accreditation', accreditation_id: 'acc_2' }),
      created_at: '2025-10-27T09:05:00.000Z', confirmed_at: '2025-10-28T18:20:00.000Z',
      paid_at: '2025-10-27T09:06:00.000Z',
    },
    {
      id: 'acc_3', user_id: 'u_ambasciatore', experience_id: 'exp_1', booking_id: 'bk_3',
      type: 'visitor', status: 'issued',
      payment_method: 'onsite', payment_status: 'due',
      price_eur: 90, discount_eur: 0, amount_eur: 90,
      qr_token: signToken({ kind: 'event_accreditation', accreditation_id: 'acc_3' }),
      created_at: '2025-10-29T16:40:00.000Z', confirmed_at: null, paid_at: null,
    },
    {
      // MF-07: prenotazione attribuita alla campagna festival, con sconto a budget
      id: 'acc_4', user_id: 'u_conv_1', experience_id: 'exp_4', booking_id: 'bk_4',
      type: 'visitor', status: 'issued',
      payment_method: 'online', payment_status: 'paid',
      price_eur: 114, discount_eur: 19, amount_eur: 95,
      qr_token: signToken({ kind: 'event_accreditation', accreditation_id: 'acc_4' }),
      created_at: '2025-11-03T12:20:00.000Z', confirmed_at: null, paid_at: '2025-11-03T12:21:00.000Z',
    },
  ];

  const timelineIngredients: TimelineIngredient[] = [
    { id: 'ti_1', name: 'Verdicchio dei Castelli di Jesi', producer: 'Cantina Jesi', certification: 'DOCG', province: 'AN', periodStart: 1987, periodEnd: 2025, rarity: 1, note: 'Bianco principe delle Marche, DOCG dal 2010.' },
    { id: 'ti_2', name: 'Tartufo nero pregiato', producer: 'Tartufaie di Acqualagna', certification: 'Locale', province: 'PU', periodStart: 1987, periodEnd: 2025, rarity: 3, note: 'Presidio stagionale dell\u2019Appennino umbro-marchigiano.' },
    { id: 'ti_3', name: 'Olive tenera ascolana', producer: 'Frantoio Piceno', certification: 'DOP', province: 'AP', periodStart: 1996, periodEnd: 2025, rarity: 2, note: 'DOP riconosciuta nel 1996, denocciolata e farcita.' },
    { id: 'ti_4', name: 'Casciotta d\u2019Urbino', producer: 'Caseificio Urbino', certification: 'DOP', province: 'PU', periodStart: 1996, periodEnd: 2025, rarity: 2, note: 'Formaggio rinascimentale, DOP dal 1996.' },
    { id: 'ti_5', name: 'Marchigiana IGP', producer: 'Allevamento Appennino Centrale', certification: 'IGP', province: 'FM', periodStart: 1996, periodEnd: 2025, rarity: 2, note: 'Vitellone bianco dell\u2019Appennino Centrale IGP.' },
    { id: 'ti_6', name: 'Maccheroncini di Campofilone', producer: 'Pastificio Campofilone', certification: 'IGP', province: 'FM', periodStart: 2013, periodEnd: 2025, rarity: 2, note: 'IGP dal 2013, pasta all\u2019uovo a velo.' },
    { id: 'ti_7', name: 'Rosso Conero', producer: 'Cantina Conero', certification: 'DOCG', province: 'AN', periodStart: 1999, periodEnd: 2025, rarity: 1, note: 'DOCG dal 1999, Montepulciano del Conero.' },
    { id: 'ti_8', name: 'Lonzino di fico', producer: 'Agrumeto Valdaso', certification: 'Slow Food', province: 'FM', periodStart: 2005, periodEnd: 2025, rarity: 3, note: 'Presidio Slow Food, salume dolce di fichi dottati.' },
    { id: 'ti_9', name: 'Pecorino dei Sibillini', producer: 'Caseificio dei Sibillini', certification: 'DOP', province: 'MC', periodStart: 2010, periodEnd: 2025, rarity: 3, note: 'DOP dal 2010, pecorino di montagna.' },
    { id: 'ti_10', name: 'Sapa (mosto cotto)', producer: 'Frantoio Piceno', certification: 'Locale', province: 'AP', periodStart: 1987, periodEnd: 2025, rarity: 2, note: 'Dolce antico piceno, base del frustingo.' },
    { id: 'ti_11', name: 'Stoccafisso ragno', producer: 'Pesca Ancona', certification: 'Locale', province: 'AN', periodStart: 1987, periodEnd: 2025, rarity: 1, note: 'Tradizione marinara di Ancona dal Settecento.' },
    { id: 'ti_12', name: 'Farina di fave', producer: 'Azienda agricola Val Metauro', certification: 'Locale', province: 'PU', periodStart: 1987, periodEnd: 2005, rarity: 3, note: 'Proteina contadina, quasi scomparsa e poi recuperata.' },
    { id: 'ti_13', name: 'Papera muta ruspante', producer: 'Allevamento Vallesina', certification: 'Locale', province: 'AN', periodStart: 1987, periodEnd: 2025, rarity: 3, note: 'Carne delle feste nella Vallesina.' },
    { id: 'ti_14', name: 'Finocchietto selvatico', producer: 'Erbe Officinali Sibillini', certification: 'Locale', province: 'MC', periodStart: 1987, periodEnd: 2025, rarity: 2, note: 'Profumo della porchetta marchigiana.' },
    { id: 'ti_15', name: 'Mistrà', producer: 'Distilleria Picena', certification: 'Locale', province: 'AP', periodStart: 1987, periodEnd: 2025, rarity: 2, note: 'Liquore all\u2019anice di Offida.' },
    { id: 'ti_16', name: 'Vernaccia di Serrapetrona', producer: 'Cantina Serrapetrona', certification: 'DOCG', province: 'MC', periodStart: 2004, periodEnd: 2025, rarity: 2, note: 'Spumante DOCG da uva Vernaccia nera.' },
    { id: 'ti_17', name: 'Lacrima di Morro d\u2019Alba', producer: 'Cantina Morro', certification: 'DOC', province: 'AN', periodStart: 2001, periodEnd: 2025, rarity: 2, note: 'Rosso aromatico DOC dal 2001.' },
    { id: 'ti_18', name: 'Olio EVO del Conero', producer: 'Frantoio Conero', certification: 'DOP', province: 'AN', periodStart: 2002, periodEnd: 2025, rarity: 1, note: 'DOP dal 2002, fruttato intenso.' },
    { id: 'ti_19', name: 'Ricotta di pecora', producer: 'Caseificio dei Sibillini', certification: 'Locale', province: 'FM', periodStart: 1987, periodEnd: 2025, rarity: 1, note: 'Base dei cargiù fermani.' },
    { id: 'ti_20', name: 'Guanciale stagionato', producer: 'Salumificio Piceno', certification: 'Locale', province: 'AP', periodStart: 1987, periodEnd: 2025, rarity: 1, note: 'Grasso nobile dei tacconi e della porchetta.' },
    { id: 'ti_21', name: 'Fichi dottati', producer: 'Agrumeto Valdaso', certification: 'Locale', province: 'FM', periodStart: 1987, periodEnd: 2025, rarity: 2, note: 'Base del lonzino e del frustingo.' },
    { id: 'ti_22', name: 'Maggiorana fresca', producer: 'Orto Valdaso', certification: 'Locale', province: 'FM', periodStart: 1987, periodEnd: 2025, rarity: 2, note: 'Erba dell\u2019orto per i cargiù.' },
    { id: 'ti_23', name: 'Acciughe dell\u2019Adriatico', producer: 'Pesca Adriatico', certification: 'Locale', province: 'AP', periodStart: 1987, periodEnd: 2025, rarity: 1, note: 'Sapienza marinara di Ancona e Offida.' },
    { id: 'ti_24', name: 'Cipolla ramata', producer: 'Orto Valle del Potenza', certification: 'Locale', province: 'MC', periodStart: 1987, periodEnd: 2012, rarity: 3, note: 'Varietà locale quasi scomparsa, recuperata nel 2012.' },
  ];

  // Applica fuori-menu seed (variante adottata)
  const rMac = recipes.find((r) => r.id === 'r_maccheroncini');
  if (rMac) rMac.fuori_menu = ['Variante plant-based: ragù di funghi porcini e lenticchie'];

  const variationChallenges: DbState['variationChallenges'] = [
    {
      id: 'ch_1', venue_id: 'v_treia', recipe_id: 'r_calcioni',
      title: 'Calcioni in versione vegetariana',
      brief: 'Riprova i calcioni di Treia senza carne e senza glutine: usa solo presidi marchigiani e raccontaci cosa cambia nel ripieno.',
      status: 'open', deadline: '2026-03-31', winner_ugc_id: null, created_at: '2025-10-20T09:00:00.000Z',
    },
    {
      id: 'ch_2', venue_id: 'v_bellini', recipe_id: 'r_stoccafisso',
      title: 'Stoccafisso senza glutine',
      brief: 'Mantieni la cottura lenta senza mescolare, ma rendi il piatto adatto a chi non assume glutine. Tecnica libera.',
      status: 'open', deadline: '2026-02-28', winner_ugc_id: null, created_at: '2025-10-25T10:30:00.000Z',
    },
    {
      id: 'ch_3', venue_id: 'v_campofilone', recipe_id: 'r_maccheroncini',
      title: 'Maccheroncini plant-based',
      brief: 'Sostituisci il ragù bianco di Marchigiana con una proposta vegetale che tenga la stessa struttura.',
      status: 'closed', deadline: '2025-09-30', winner_ugc_id: 'ugc_1', created_at: '2025-08-01T08:00:00.000Z',
    },
  ];

  // MF-09: comunicazioni di esempio per mostrare il centro notifiche nel profilo.
  const notifications: DbState['notifications'] = [
    {
      id: 'ntf_1', user_id: 'u_ambasciatore', kind: 'claim_received', category: 'referral',
      subject: 'Claim da Giulia al tavolo: conferma l’invito',
      body: 'Giulia al tavolo si è iscritta e ha indicato il tuo codice invito V0TANT. Se è corretto, conferma il claim dal profilo: solo dopo la conferma l’invito può essere validato con un voto o una variante.',
      email: 'sara@example.it', status: 'sent', created_at: '2025-11-02T19:30:00.000Z',
      scheduled_at: '2025-11-02T19:30:00.000Z', sent_at: '2025-11-02T19:30:20.000Z', read_at: '2025-11-03T08:10:00.000Z',
      dedupe_key: 'claim_received:seed_claim', meta: { edge_id: 'seed_claim', name: 'Giulia al tavolo' },
    },
    {
      id: 'ntf_2', user_id: 'u_ambasciatore', kind: 'referral_validated', category: 'referral',
      subject: 'Invito validato: Amico Ambasciatore 1',
      body: 'Amico Ambasciatore 1 ha partecipato al concorso: l’invito è ora validato e conta per i tuoi livelli. Controlla il kit in /kit per invitare altre persone al tavolo.',
      email: 'sara@example.it', status: 'sent', created_at: '2025-10-20T11:20:00.000Z',
      scheduled_at: '2025-10-20T11:20:00.000Z', sent_at: '2025-10-20T11:20:15.000Z', read_at: null,
      dedupe_key: 'referral_validated:seed_a1', meta: { edge_id: 'seed_a1', name: 'Amico Ambasciatore 1' },
    },
    {
      id: 'ntf_3', user_id: 'u_conv_1', kind: 'booking_confirmed', category: 'bookings',
      subject: 'Prenotazione confermata: Itinerario Inter-Provinciale',
      body: 'La prenotazione è registrata per 1 persone. Il QR di presenza è nel tuo account: aprirlo permette di confermare la presenza e, se hai scelto il pagamento in loco, di saldare l’importo dovuto.',
      email: 'u_conv_1@example.it', status: 'queued', created_at: '2025-11-03T12:20:00.000Z',
      scheduled_at: '2025-11-03T12:20:00.000Z', sent_at: null, read_at: null,
      dedupe_key: 'booking_confirmed:bk_4', meta: { booking_id: 'bk_4' },
    },
    {
      id: 'ntf_4', user_id: 'u_a_f1', kind: 'welcome_reward', category: 'rewards',
      subject: 'Premio di benvenuto attivo: -10% per 60 giorni',
      body: 'Il premio premio di benvenuto -10% è nel tuo portafoglio e scade il 31 dicembre 2026. Si usa una volta sola su una prenotazione dal catalogo esperienze; il 20% del livello resta prioritario.',
      email: 'u_a_f1@example.it', status: 'sent', created_at: '2025-10-05T09:00:00.000Z',
      scheduled_at: '2025-10-05T09:00:00.000Z', sent_at: '2025-10-05T09:00:30.000Z', read_at: '2025-10-06T07:40:00.000Z',
      dedupe_key: 'welcome_reward:vou_7', meta: { voucher_id: 'vou_7' },
    },
  ];

  const notificationSettings: DbState['notificationSettings'] = allUsers.map((u) => ({
    user_id: u.id,
    email_enabled: true,
    categories: { referral: true, rewards: true, bookings: true, campaigns: true },
  }));

  return {
    schema_version: SCHEMA_VERSION,
    users: allUsers,
    venues,
    venueMemberships,
    recipes,
    votes,
    referralEdges,
    campaigns,
    badges,
    vouchers,
    ugcVariations,
    variationChallenges,
    vipInvitations: [
      {
        id: 'vip_1', sender_id: 'v_bellini', sender_kind: 'venue', invitee_email: 'valentina@guida-gusto.it',
        invitee_name: 'Valentina Ricci', target_role: 'opinion_leader',
        invite_token: signToken({ kind: 'vip_invite', invite_id: 'vip_1' }), status: 'accepted', venue_id: 'v_bellini', created_at: NOW,
      },
    ],
    evaluations,
    experiences,
    experienceBookings,
    accreditations,
    // MF-12: esposizioni demo dell'esperimento A/B sul festival (8 A / 6 B).
    marketingEvents: Array.from({ length: 14 }, (_, i) => ({
      id: `evt_exp_${i + 1}`,
      type: 'experiment_exposed' as const,
      user_id: null,
      code: 'FESTA1',
      channel: null,
      at: `2025-11-${String(5 + (i % 6)).padStart(2, '0')}T10:${String(10 + i).padStart(2, '0')}:00.000Z`,
      meta: {
        experiment_id: 'exp_festival_ab',
        campaign_id: 'cmp_festival',
        variant: i < 8 ? 'A' : 'B',
        bucket: (i * 7) % 100,
        visitor: `demo_${i + 1}`,
      },
    })),
    notifications,
    notificationSettings,
    pressBookings: [],
    surveys: [],
    flags: [
      { key: 'referral_tracker_v2', enabled: true, variant: 'progress_bars', description: 'Tracker referral con barre di avanzamento X/5 e X/10' },
      { key: 'cta_booking_variant', enabled: true, variant: 'A', description: 'CTA prenotazione esperienza: variante A vs B (A/B test)' },
      { key: 'menu_lab_enabled', enabled: true, variant: 'on', description: 'Abilita pubblicazione ricette Menu Lab per ristoratori' },
      { key: 'research_survey_post_vote', enabled: true, variant: 'on', description: 'Micro-survey post-voto per marketing research' },
    ],
    tableQrs: [],
    timelineIngredients,
    counters: { vote: votes.length, voucher: vouchers.length, ugc: ugcVariations.length },
  };
}
