'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import QrCode from '@/components/QrCode';
import VenueStaffPanel from '@/components/VenueStaffPanel';
import VenueCampaignPanel from '@/components/VenueCampaignPanel';

interface Venue {
  id: string;
  name: string;
  type: string;
  province: string;
  town: string;
  visibility_score: number;
}

interface Recipe {
  id: string;
  title: string;
  venue_id: string;
  mode: string;
}

interface Ugc {
  id: string;
  title: string;
  base_recipe_id: string;
  adopted_by_venue: boolean;
  author: { name: string } | null;
}

interface Challenge {
  id: string;
  recipe_id: string;
  title: string;
  brief: string;
  status: 'open' | 'closed';
  deadline: string;
  winner_ugc_id: string | null;
  recipe: { id: string; title: string } | null;
  stats: { participants: number; likes: number };
  winner: { id: string; title: string } | null;
  winnerAuthor: { name: string } | null;
}

interface RosterRow {
  id: string;
  status: 'issued' | 'confirmed' | 'checked_in';
  type: 'visitor' | 'showcooking' | 'popular_jury' | 'vip_guest';
  paymentMethod: 'online' | 'onsite';
  paymentStatus: 'due' | 'paid';
  amountEur: number;
  discountEur: number;
  holder: { id: string; name: string; role: string; tier: string | null } | null;
}

interface VenueEvent {
  id: string;
  title: string;
  booked: number;
  capacity: number;
  roster: RosterRow[];
}

interface Analytics {
  recipes: number;
  votes: number;
  ugcVariations: number;
  ugcAdopted: number;
  evaluations: number;
  technicalAvg: number;
  kFactor: number;
  surveys: number;
  surveyAnswers: Array<{ question: string; answer: string }>;
  visibilityScore: number;
  communityCatalyst: boolean;
  ugcToLeader: number;
}

export default function DashboardPage() {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [venueId, setVenueId] = useState('');
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [ugc, setUgc] = useState<Ugc[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [events, setEvents] = useState<VenueEvent[]>([]);

  // Form sfida di variazione
  const [chRecipe, setChRecipe] = useState('');
  const [chTitle, setChTitle] = useState('');
  const [chBrief, setChBrief] = useState('');
  const [chDeadline, setChDeadline] = useState('');

  // Form invito VIP
  const [vipEmail, setVipEmail] = useState('');
  const [vipName, setVipName] = useState('');
  const [vipRole, setVipRole] = useState('opinion_leader');
  const [vipLink, setVipLink] = useState('');

  // Form QR tavolo
  const [qrLabel, setQrLabel] = useState('Tavolo 1');
  const [qrRecipe, setQrRecipe] = useState('');
  const [qrToken, setQrToken] = useState('');

  // Form riscatto voucher
  const [redeemToken, setRedeemToken] = useState('');
  const [redeemMsg, setRedeemMsg] = useState('');

  // Composer ricetta B2B completo (§3.1)
  const [newTitle, setNewTitle] = useState('');
  const [newStory, setNewStory] = useState('');
  const [newMode, setNewMode] = useState<'contest' | 'menu_lab'>('menu_lab');
  const [newTown, setNewTown] = useState('');
  const [newIngredients, setNewIngredients] = useState<Array<{
    name: string;
    producer: string;
    certification: string;
    province: string;
    quantity: string;
  }>>([{ name: '', producer: '', certification: 'Locale', province: 'AN', quantity: '' }]);
  const [newTech, setNewTech] = useState('');
  const [newAllergens, setNewAllergens] = useState<string[]>([]);

  const load = async (vid: string) => {
    const [v, r, u, a] = await Promise.all([
      api<{ venues: Venue[] }>('/api/venues').catch(() => ({ venues: [] as Venue[] })),
      api<{ recipes: Recipe[] }>('/api/recipes').catch(() => ({ recipes: [] as Recipe[] })),
      api<{ variations: Ugc[] }>('/api/ugc').catch(() => ({ variations: [] as Ugc[] })),
      api<{ analytics: Analytics }>(`/api/venues/${vid}/analytics`).catch(() => ({ analytics: null as unknown as Analytics })),
    ]);
    setVenues(v.venues);
    const mine = r.recipes.filter((x) => x.venue_id === vid);
    api<{ challenges: Challenge[] }>(`/api/challenges?venue_id=${vid}`)
      .then((d) => setChallenges(d.challenges))
      .catch(() => setChallenges([]));
    api<{ events: VenueEvent[] }>(`/api/venues/${vid}/accreditations`)
      .then((d) => setEvents(d.events))
      .catch(() => setEvents([]));
    setRecipes(mine);
    setUgc(u.variations.filter((x) => mine.some((m) => m.id === x.base_recipe_id)));
    setAnalytics(a.analytics);
  };

  // Solo le strutture che l'account gestisce: nessuna "prima struttura" di altri.
  useEffect(() => {
    api<{ venues: Venue[] }>('/api/venues?mine=1')
      .then((d) => {
        setVenues(d.venues);
        if (d.venues.length) {
          setVenueId(d.venues[0].id);
          load(d.venues[0].id);
        }
      })
      .catch((e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeVenue = (vid: string) => {
    setVenueId(vid);
    load(vid);
  };

  const createVip = async () => {
    setError('');
    try {
      const d = await api<{ link: string }>('/api/invites/vip', {
        method: 'POST',
        body: JSON.stringify({
          sender_kind: 'venue',
          venue_id: venueId,
          invitee_email: vipEmail,
          invitee_name: vipName,
          target_role: vipRole,
        }),
      });
      setVipLink(d.link);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const createQr = async () => {
    try {
      const d = await api<{ qr: { token: string } }>('/api/venues/' + venueId + '/qr', {
        method: 'POST',
        body: JSON.stringify({ label: qrLabel, recipe_id: qrRecipe || undefined }),
      });
      setQrToken(d.qr.token);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const redeem = async () => {
    setRedeemMsg('');
    try {
      await api('/api/vouchers/redeem', {
        method: 'POST',
        body: JSON.stringify({ qr_token: redeemToken, venue_id: venueId }),
      });
      setRedeemMsg('Voucher riscattato con successo. Il riscatto è atomico: non può essere ripetuto.');
    } catch (e) {
      setRedeemMsg(`Riscatto rifiutato: ${(e as Error).message}`);
    }
  };

  const adopt = async (id: string) => {
    try {
      await api(`/api/ugc/${id}/adopt`, { method: 'POST', body: JSON.stringify({ venue_id: venueId }) });
      setMsg('Variante adottata come fuori-menu.');
      load(venueId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const checkIn = async (id: string, collectPayment = false) => {
    setError('');
    try {
      await api(`/api/accreditations/${id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ collectPayment }),
      });
      setMsg('Check-in registrato: accredito utilizzato all’ingresso.');
      load(venueId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const launchChallenge = async () => {
    setError('');
    setMsg('');
    try {
      await api('/api/challenges', {
        method: 'POST',
        body: JSON.stringify({
          venue_id: venueId,
          recipe_id: chRecipe,
          title: chTitle,
          brief: chBrief,
          deadline: chDeadline,
        }),
      });
      setMsg('Sfida di Variazione pubblicata: gli utenti possono candidare la loro variante.');
      setChTitle('');
      setChBrief('');
      setChDeadline('');
      load(venueId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const closeChallenge = async (id: string) => {
    setError('');
    try {
      const d = await api<{ winner: { title: string }; author: { name: string } | null }>(`/api/challenges/${id}/close`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setMsg(`Sfida chiusa: «${d.winner.title}» diventa fuori-menu${d.author ? ` con menzione di ${d.author.name}` : ''}.`);
      load(venueId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const updateIngredient = (idx: number, patch: Partial<(typeof newIngredients)[number]>) =>
    setNewIngredients((rows) => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const createRecipe = async () => {
    setError('');
    try {
      await api('/api/recipes', {
        method: 'POST',
        body: JSON.stringify({
          venue_id: venueId,
          title: newTitle,
          story: newStory,
          mode: newMode,
          origin_town: newTown || undefined,
          ingredients: newIngredients
            .filter((i) => i.name.trim() && i.producer.trim())
            .map((i) => ({
              name: i.name,
              producer: i.producer,
              certification: i.certification || null,
              province: i.province,
              quantity: i.quantity || undefined,
            })),
          techniques: newTech.split(',').map((t) => t.trim()).filter(Boolean),
          allergens: newAllergens,
        }),
      });
      setMsg(
        `Ricetta ${newMode === 'contest' ? 'in gara' : 'Menu Lab'} pubblicata con filiera mappata.`,
      );
      setNewTitle('');
      setNewStory('');
      setNewTech('');
      setNewAllergens([]);
      setNewIngredients([{ name: '', producer: '', certification: 'Locale', province: venue?.province ?? 'AN', quantity: '' }]);
      load(venueId);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const venue = venues.find((v) => v.id === venueId);

  // Area riservata: chi non gestisce strutture non vede questa dashboard.
  if (!error && venues.length === 0) {
    return (
      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <span className="tag">Area riservata</span>
            <h2>Dashboard strutture</h2>
            <p>
              Questa dashboard è riservata a chi gestisce una struttura (owner o manager).
              Il tuo account è un profilo partecipante: dal profilo puoi seguire referral,
              premi e comunicazioni.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn primary" href="/profilo">Vai al tuo profilo</Link>
            <Link className="btn" href="/referral">Hub referral</Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <span className="tag">B2B Growth Tools</span>
          <h2>Dashboard strutture</h2>
          <p>
            Ricette in gara e Menu Lab, inviti VIP nominativi, QR da tavolo, riscatto
            voucher e approvazione varianti UGC come fuori-menu.
          </p>
        </div>

        <div className="filters">
          <label style={{ fontWeight: 900, fontSize: 12, textTransform: 'uppercase' }} htmlFor="venue-select">
            Struttura
          </label>
          <select id="venue-select" value={venueId} onChange={(e) => changeVenue(e.target.value)}>
            {venues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} — {v.town} ({v.province})
              </option>
            ))}
          </select>
          {venue ? (
            <span style={{ fontWeight: 800, fontSize: 12, textTransform: 'uppercase' }}>
              {venue.type} · Visibilità {venue.visibility_score}/100
            </span>
          ) : null}
          {analytics?.communityCatalyst ? (
            <span className="mode-tag" style={{ background: 'var(--green)' }}>Catalizzatore di Community</span>
          ) : null}
        </div>

        {msg ? <div className="notice ok">{msg}</div> : null}
        {error ? <div className="notice err">{error}</div> : null}

        {analytics ? (
          <div className="kv" style={{ marginBottom: 24 }}>
            <div className="kv-box"><b>{analytics.recipes}</b><span>Ricette</span></div>
            <div className="kv-box"><b>{analytics.votes}</b><span>Voti</span></div>
            <div className="kv-box"><b>{analytics.ugcVariations}</b><span>Varianti UGC</span></div>
            <div className="kv-box"><b>{analytics.ugcAdopted}</b><span>Fuori-menu adottati</span></div>
            <div className="kv-box"><b>{analytics.technicalAvg || '—'}</b><span>Media tecnica</span></div>
            <div className="kv-box"><b>{analytics.kFactor}</b><span>K-factor</span></div>
            <div className="kv-box"><b>{analytics.surveys}</b><span>Risposte survey</span></div>
            <div className="kv-box">
              <b>{analytics.communityCatalyst ? 'Sì' : `−${analytics.ugcToLeader}`}</b>
              <span>{analytics.communityCatalyst ? 'Badge Catalizzatore' : 'Re-Cook dal leader'}</span>
            </div>
          </div>
        ) : null}

        <div className="two-col">
          <div>
            <div className="panel">
              <div className="panel-head"><h3>Le tue ricette</h3></div>
              <div className="panel-body">
                {recipes.map((r) => (
                  <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1.5px solid var(--paper-2)', flexWrap: 'wrap' }}>
                    <b style={{ flex: 1, minWidth: 180 }}>{r.title}</b>
                    <span className={`mode-tag ${r.mode === 'contest' ? 'mode-contest' : 'mode-menu_lab'}`}>
                      {r.mode === 'contest' ? 'Concorso' : 'Menu Lab'}
                    </span>
                    <Link className="btn small" href={`/ricetta/${r.id}`}>Apri scheda</Link>
                  </div>
                ))}
                {recipes.length === 0 ? <div className="empty">Nessuna ricetta per questa struttura</div> : null}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Composer ricetta e filiera (§3.1)</h3></div>
              <div className="panel-body">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="new-mode">Modalità</label>
                    <select id="new-mode" value={newMode} onChange={(e) => setNewMode(e.target.value as 'contest' | 'menu_lab')}>
                      <option value="menu_lab">Menu Lab (test di mercato)</option>
                      <option value="contest">In gara nel concorso</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="new-town">Borgo / località del piatto</label>
                    <input id="new-town" value={newTown} onChange={(e) => setNewTown(e.target.value)} placeholder={venue?.town ?? 'Es. Treia'} />
                  </div>
                  <div className="field full">
                    <label htmlFor="new-title">Titolo del piatto</label>
                    <input id="new-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Es. Tagliatelle al nero di seppia" />
                  </div>
                  <div className="field full">
                    <label htmlFor="new-story">Storia del piatto</label>
                    <textarea id="new-story" value={newStory} onChange={(e) => setNewStory(e.target.value)} placeholder="Origine, territorio, memoria di famiglia…" />
                  </div>
                </div>

                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 900, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                    Mappatura ingredienti → produttori
                  </div>
                  {newIngredients.map((ing, idx) => (
                    <div className="ingredient-editor" key={idx}>
                      <input
                        aria-label={`Nome ingrediente ${idx + 1}`}
                        value={ing.name}
                        onChange={(e) => updateIngredient(idx, { name: e.target.value })}
                        placeholder="Ingrediente"
                      />
                      <input
                        aria-label={`Produttore ${idx + 1}`}
                        value={ing.producer}
                        onChange={(e) => updateIngredient(idx, { producer: e.target.value })}
                        placeholder="Produttore marchigiano"
                      />
                      <select
                        aria-label={`Certificazione ${idx + 1}`}
                        value={ing.certification}
                        onChange={(e) => updateIngredient(idx, { certification: e.target.value })}
                      >
                        {['DOP', 'IGP', 'DOCG', 'DOC', 'Slow Food', 'Locale'].map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        aria-label={`Provincia ${idx + 1}`}
                        value={ing.province}
                        onChange={(e) => updateIngredient(idx, { province: e.target.value })}
                      >
                        {['PU', 'AN', 'MC', 'FM', 'AP'].map((pv) => (
                          <option key={pv} value={pv}>{pv}</option>
                        ))}
                      </select>
                      <input
                        aria-label={`Quantità ${idx + 1}`}
                        value={ing.quantity}
                        onChange={(e) => updateIngredient(idx, { quantity: e.target.value })}
                        placeholder="300 g"
                      />
                      <button
                        className="btn small"
                        onClick={() => setNewIngredients((rows) => rows.filter((_, i) => i !== idx))}
                        disabled={newIngredients.length === 1}
                      >
                        Rimuovi
                      </button>
                    </div>
                  ))}
                  <button
                    className="btn small"
                    style={{ marginTop: 8 }}
                    onClick={() =>
                      setNewIngredients((rows) => [
                        ...rows,
                        { name: '', producer: '', certification: 'Locale', province: venue?.province ?? 'AN', quantity: '' },
                      ])
                    }
                  >
                    + Aggiungi ingrediente
                  </button>
                </div>

                <div className="form-grid" style={{ marginTop: 14 }}>
                  <div className="field full">
                    <label htmlFor="new-tech">Tecniche di cottura (separate da virgola)</label>
                    <input
                      id="new-tech"
                      value={newTech}
                      onChange={(e) => setNewTech(e.target.value)}
                      placeholder="Sfoglatura a mano, Cottura al forno"
                    />
                  </div>
                  <div className="field full">
                    <label>Allergeni dichiarati</label>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {['Glutine', 'Uovo', 'Latte', 'Pesce', 'Crostacei', 'Frutta a guscio', 'Sedano', 'Soia'].map((a) => (
                        <label
                          key={a}
                          className="check-row"
                          style={{
                            border: '1.5px solid var(--ink)',
                            padding: '6px 10px',
                            background: newAllergens.includes(a) ? 'var(--yellow)' : '#fff',
                            fontSize: 12,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={newAllergens.includes(a)}
                            onChange={() =>
                              setNewAllergens((cur) => (cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a]))
                            }
                          />
                          {a}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  className="btn primary"
                  style={{ marginTop: 14 }}
                  disabled={
                    newTitle.trim().length < 5 ||
                    !newIngredients.some((i) => i.name.trim() && i.producer.trim())
                  }
                  onClick={createRecipe}
                >
                  Pubblica ricetta con filiera
                </button>
                <p style={{ fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                  Ogni ingrediente richiede un produttore: è la filiera che alimenta schede ricetta,
                  press kit e valutazioni tecniche.
                </p>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Varianti UGC da approvare (fuori-menu)</h3></div>
              <div className="panel-body">
                {ugc.length === 0 ? (
                  <div className="empty">Nessuna variante sulle tue ricette</div>
                ) : (
                  ugc.map((u) => (
                    <div key={u.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 0', borderBottom: '1.5px solid var(--paper-2)', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <b>{u.title}</b>
                        <div style={{ fontSize: 12, fontWeight: 700 }}>di {u.author?.name ?? 'Utente'}</div>
                      </div>
                      {u.adopted_by_venue ? (
                        <span className="adopted-tag">Adottata</span>
                      ) : (
                        <button className="btn small" onClick={() => adopt(u.id)}>Adotta come fuori-menu</button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Accrediti evento (showcooking e giurie)</h3></div>
              <div className="panel-body">
                {events.length === 0 ? (
                  <div className="empty">Nessuna esperienza prenotabile per questa struttura</div>
                ) : (
                  events.map((ev) => (
                    <div key={ev.id} style={{ marginBottom: 16 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                        <b>{ev.title}</b>
                        <span className="t-meta">
                          {ev.booked}/{ev.capacity} posti · {ev.roster.length} accrediti
                        </span>
                      </div>
                      {ev.roster.length === 0 ? (
                        <div className="t-meta">Nessun QR emesso: arriva con la prima prenotazione</div>
                      ) : (
                        ev.roster.map((r) => (
                          <div className="challenge-row" key={r.id}>
                            <div style={{ flex: 1, minWidth: 170 }}>
                              <b>{r.holder?.name ?? 'Utente'}</b>
                              <div className="t-meta">
                                {r.type === 'showcooking'
                                  ? 'Showcooking'
                                  : r.type === 'vip_guest'
                                    ? 'Ospite VIP'
                                    : r.type === 'popular_jury'
                                      ? 'Giuria popolare'
                                      : 'Ingresso prenotato'}
                                {' · '}
                                {r.holder?.tier ?? r.holder?.role.replace('_', ' ')}
                                {' · '}
                                {r.paymentStatus === 'paid'
                                  ? `pagato € ${r.amountEur}`
                                  : `da incassare € ${r.amountEur}`}
                              </div>
                            </div>
                            <span className={`status-pill ${r.status === 'issued' ? 'pending' : 'ok'}`}>
                              {r.status === 'issued' ? 'da confermare' : r.status === 'confirmed' ? 'confermato' : 'check-in'}
                            </span>
                            {r.status === 'confirmed' ? (
                              <button className="btn small primary" onClick={() => checkIn(r.id)}>
                                {r.paymentStatus === 'paid' ? 'Registra check-in' : 'Incassa e check-in'}
                              </button>
                            ) : null}
                          </div>
                        ))
                      )}
                    </div>
                  ))
                )}
                <p style={{ fontSize: 12, fontWeight: 700 }}>
                  Ogni prenotazione emette un QR: apre la conferma di presenza e il pagamento per chi
                  non ha saldato online. Qui si incassa alla presenza e si registra il check-in.
                </p>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Sfide di Variazione</h3></div>
              <div className="panel-body">
                {challenges.length === 0 ? (
                  <div className="empty">Nessuna sfida lanciata su questa struttura</div>
                ) : (
                  challenges.map((c) => (
                    <div className="challenge-row" key={c.id}>
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <b>{c.title}</b>
                        <div className="t-meta">
                          {c.recipe?.title} · {c.stats.participants} varianti · {c.stats.likes} like · scadenza{' '}
                          {new Date(c.deadline).toLocaleDateString('it-IT')}
                        </div>
                        {c.winner ? (
                          <div className="t-meta">
                            Vincitrice: «{c.winner.title}» di {c.winnerAuthor?.name ?? 'utente'}
                          </div>
                        ) : null}
                      </div>
                      <span className={`status-pill ${c.status === 'open' ? 'pending' : 'ok'}`}>
                        {c.status === 'open' ? 'aperta' : 'chiusa'}
                      </span>
                      {c.status === 'open' ? (
                        <button
                          className="btn small primary"
                          onClick={() => closeChallenge(c.id)}
                          disabled={c.stats.participants === 0}
                        >
                          Premia la migliore
                        </button>
                      ) : null}
                    </div>
                  ))
                )}

                <div className="challenge-form">
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="ch-recipe">Ricetta della sfida</label>
                      <select id="ch-recipe" value={chRecipe} onChange={(e) => setChRecipe(e.target.value)}>
                        <option value="">Seleziona…</option>
                        {recipes.map((r) => (
                          <option key={r.id} value={r.id}>{r.title}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="ch-deadline">Scadenza</label>
                      <input id="ch-deadline" type="date" value={chDeadline} onChange={(e) => setChDeadline(e.target.value)} />
                    </div>
                    <div className="field full">
                      <label htmlFor="ch-title">Titolo della sfida</label>
                      <input id="ch-title" value={chTitle} onChange={(e) => setChTitle(e.target.value)} placeholder="Es. Calcioni in versione vegetariana" />
                    </div>
                    <div className="field full">
                      <label htmlFor="ch-brief">Brief per la community</label>
                      <textarea id="ch-brief" value={chBrief} onChange={(e) => setChBrief(e.target.value)} placeholder="Cosa vuoi far sperimentare: ingredienti, tecniche, vincoli…" />
                    </div>
                  </div>
                  <button
                    className="btn small primary"
                    style={{ marginTop: 10 }}
                    disabled={!chRecipe || chTitle.trim().length < 5 || !chDeadline}
                    onClick={launchChallenge}
                  >
                    Lancia la sfida
                  </button>
                </div>
              </div>
            </div>

            {analytics && analytics.surveyAnswers.length > 0 ? (
              <div className="panel">
                <div className="panel-head"><h3>Marketing research (micro-survey)</h3></div>
                <div className="panel-body">
                  <table className="table">
                    <thead><tr><th>Domanda</th><th>Risposta</th></tr></thead>
                    <tbody>
                      {analytics.surveyAnswers.map((s, i) => (
                        <tr key={i}><td>{s.question}</td><td>{s.answer}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>

          <div>
            <div className="panel">
              <div className="panel-head"><h3>Invito VIP nominativo</h3></div>
              <div className="panel-body">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="vip-name">Nome opinion leader / chef</label>
                    <input id="vip-name" value={vipName} onChange={(e) => setVipName(e.target.value)} placeholder="Es. Valentina Ricci" />
                  </div>
                  <div className="field">
                    <label htmlFor="vip-email">Email</label>
                    <input id="vip-email" type="email" value={vipEmail} onChange={(e) => setVipEmail(e.target.value)} placeholder="nome@testata.it" />
                  </div>
                  <div className="field full">
                    <label htmlFor="vip-role">Ruolo atteso</label>
                    <select id="vip-role" value={vipRole} onChange={(e) => setVipRole(e.target.value)}>
                      <option value="opinion_leader">Opinion Leader</option>
                      <option value="pro_chef">Chef professionista</option>
                      <option value="press_critic">Critico / stampa</option>
                    </select>
                  </div>
                </div>
                <button className="btn small primary" style={{ marginTop: 12 }} disabled={!vipEmail.trim()} onClick={createVip}>
                  Genera invito ufficiale
                </button>
                {vipLink ? (
                  <div style={{ marginTop: 12 }}>
                    <div className="mono">{vipLink}</div>
                    <p style={{ fontSize: 12, fontWeight: 600 }}>Link con token firmato: all\u2019accettazione il VIP può valutare e prenotare la degustazione.</p>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>QR da tavolo / camera</h3></div>
              <div className="panel-body">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="qr-label">Etichetta</label>
                    <input id="qr-label" value={qrLabel} onChange={(e) => setQrLabel(e.target.value)} placeholder="Tavolo 12" />
                  </div>
                  <div className="field">
                    <label htmlFor="qr-recipe">Ricetta collegata</label>
                    <select id="qr-recipe" value={qrRecipe} onChange={(e) => setQrRecipe(e.target.value)}>
                      <option value="">Tutte le ricette</option>
                      {recipes.map((r) => (
                        <option key={r.id} value={r.id}>{r.title}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <button className="btn small" style={{ marginTop: 12 }} onClick={createQr}>
                  Genera QR univoco
                </button>
                {qrToken ? (
                  <div style={{ marginTop: 16, textAlign: 'center' }}>
                    <QrCode value={`/t/${encodeURIComponent(qrToken)}`} size={150} label={qrLabel} />
                  </div>
                ) : null}
              </div>
            </div>

            <VenueStaffPanel venueId={venueId} />

            <VenueCampaignPanel venueId={venueId} />

            <div className="panel">
              <div className="panel-head"><h3>Valida voucher cliente (scanner)</h3></div>
              <div className="panel-body">
                <div className="field">
                  <label htmlFor="redeem">Token QR del voucher</label>
                  <input id="redeem" value={redeemToken} onChange={(e) => setRedeemToken(e.target.value)} placeholder="Incolla il token letto dal QR" />
                </div>
                <button className="btn small primary" style={{ marginTop: 12 }} disabled={!redeemToken.trim()} onClick={redeem}>
                  Riscatta voucher
                </button>
                {redeemMsg ? <div className="notice info" style={{ marginTop: 12 }}>{redeemMsg}</div> : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
