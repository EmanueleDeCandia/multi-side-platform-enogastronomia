'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api } from '@/lib/client';

interface Recipe {
  id: string;
  title: string;
  origin_town: string;
  province_origin: string;
}

interface Venue {
  id: string;
  name: string;
  town: string;
}

const CRITERIA: Array<{ key: string; label: string; weight: string }> = [
  { key: 'territorial', label: 'Aderenza territoriale', weight: '25%' },
  { key: 'raw_materials', label: 'Qualità materie prime', weight: '25%' },
  { key: 'technique', label: 'Tecnica di esecuzione', weight: '20%' },
  { key: 'balance', label: 'Equilibrio gustativo', weight: '15%' },
  { key: 'innovation', label: 'Innovazione', weight: '15%' },
];

function StampaInner() {
  const params = useSearchParams();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // Accreditamento
  const [accName, setAccName] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [accRole, setAccRole] = useState('opinion_leader');

  // Valutazione
  const [evalRecipe, setEvalRecipe] = useState('');
  const [criteria, setCriteria] = useState<Record<string, number>>({ territorial: 80, raw_materials: 80, technique: 80, balance: 80, innovation: 80 });
  const [note, setNote] = useState('');

  // Press kit
  const [kitRecipe, setKitRecipe] = useState('');
  const [kit, setKit] = useState<unknown>(null);

  // Prenotazione tavola stampa
  const [bookVenue, setBookVenue] = useState('');
  const [bookDate, setBookDate] = useState('');

  // Accettazione invito VIP
  const [inviteToken, setInviteToken] = useState(params.get('token') ?? '');

  useEffect(() => {
    api<{ recipes: Recipe[] }>('/api/recipes').then((d) => setRecipes(d.recipes)).catch(() => {});
    api<{ venues: Venue[] }>('/api/venues').then((d) => setVenues(d.venues)).catch(() => {});
  }, []);

  const accredit = async () => {
    setError('');
    try {
      await api('/api/press/accredit', {
        method: 'POST',
        body: JSON.stringify({ name: accName, email: accEmail, role: accRole }),
      });
      setMsg('Accreditamento completato. Ora seleziona questo utente dal menu demo in alto per valutare.');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const evaluate = async () => {
    setError('');
    try {
      const d = await api<{ evaluation: { weighted_score: number } }>('/api/press/evaluate', {
        method: 'POST',
        body: JSON.stringify({ recipe_id: evalRecipe, criteria, note }),
      });
      setMsg(`Valutazione registrata. Punteggio ponderato: ${d.evaluation.weighted_score}/100.`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const loadKit = async () => {
    try {
      const d = await api(`/api/press/kit/${kitRecipe}`);
      setKit(d);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const bookTable = async () => {
    setError('');
    try {
      await api('/api/press/booking', { method: 'POST', body: JSON.stringify({ venue_id: bookVenue, date: bookDate }) });
      setMsg('Richiesta degustazione inviata alla struttura.');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const acceptInvite = async () => {
    setError('');
    try {
      await api('/api/invites/accept', { method: 'POST', body: JSON.stringify({ token: inviteToken }) });
      setMsg('Invito accettato: ruolo VIP attivato e valutazione sbloccata.');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <span className="tag">Authority &amp; Trust Layer</span>
          <h2>Stampa, opinion leader e chef pro</h2>
          <p>
            Accreditamento verificato, scheda di valutazione tecnica ponderata,
            press kit dinamici e prenotazione tavole stampa.
          </p>
        </div>

        {msg ? <div className="notice ok">{msg}</div> : null}
        {error ? <div className="notice err">{error}</div> : null}

        <div className="two-col">
          <div>
            <div className="panel">
              <div className="panel-head"><h3>Scheda di valutazione tecnica</h3></div>
              <div className="panel-body">
                <div className="field" style={{ marginBottom: 12 }}>
                  <label htmlFor="eval-recipe">Ricetta da valutare</label>
                  <select id="eval-recipe" value={evalRecipe} onChange={(e) => setEvalRecipe(e.target.value)}>
                    <option value="">Seleziona…</option>
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>{r.title} — {r.origin_town}</option>
                    ))}
                  </select>
                </div>
                {CRITERIA.map((c) => (
                  <div className="field" key={c.key} style={{ marginBottom: 10 }}>
                    <label htmlFor={`cr-${c.key}`}>{c.label} (peso {c.weight}) — {criteria[c.key]}/100</label>
                    <input
                      id={`cr-${c.key}`} type="range" min={0} max={100} value={criteria[c.key]}
                      onChange={(e) => setCriteria((cur) => ({ ...cur, [c.key]: Number(e.target.value) }))}
                    />
                  </div>
                ))}
                <div className="field">
                  <label htmlFor="eval-note">Nota del valutatore</label>
                  <textarea id="eval-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Giudizio tecnico…" />
                </div>
                <button className="btn small primary" style={{ marginTop: 12 }} disabled={!evalRecipe} onClick={evaluate}>
                  Invia valutazione
                </button>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Press kit dinamico</h3></div>
              <div className="panel-body">
                <div className="field" style={{ marginBottom: 12 }}>
                  <label htmlFor="kit-recipe">Ricetta</label>
                  <select id="kit-recipe" value={kitRecipe} onChange={(e) => setKitRecipe(e.target.value)}>
                    <option value="">Seleziona…</option>
                    {recipes.map((r) => (
                      <option key={r.id} value={r.id}>{r.title}</option>
                    ))}
                  </select>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn small" disabled={!kitRecipe} onClick={loadKit}>
                    Genera press kit
                  </button>
                  <a
                    className="btn small primary"
                    href={kitRecipe ? `/api/press/kit/${kitRecipe}?format=md` : '#'}
                    aria-disabled={!kitRecipe}
                    onClick={(e) => {
                      if (!kitRecipe) e.preventDefault();
                    }}
                  >
                    Scarica dossier (.md)
                  </a>
                </div>
                {kit ? (
                  <pre className="mono" style={{ marginTop: 14, background: 'var(--paper)', border: 'var(--border)', padding: 14, overflowX: 'auto' }}>
                    {JSON.stringify(kit, null, 2)}
                  </pre>
                ) : null}
              </div>
            </div>
          </div>

          <div>
            <div className="panel">
              <div className="panel-head"><h3>Accreditamento stampa / pro</h3></div>
              <div className="panel-body">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="acc-name">Nome</label>
                    <input id="acc-name" value={accName} onChange={(e) => setAccName(e.target.value)} placeholder="Es. Valentina Ricci" />
                  </div>
                  <div className="field">
                    <label htmlFor="acc-email">Email professionale</label>
                    <input id="acc-email" type="email" value={accEmail} onChange={(e) => setAccEmail(e.target.value)} placeholder="nome@testata.it" />
                  </div>
                  <div className="field full">
                    <label htmlFor="acc-role">Ruolo</label>
                    <select id="acc-role" value={accRole} onChange={(e) => setAccRole(e.target.value)}>
                      <option value="opinion_leader">Opinion Leader</option>
                      <option value="pro_chef">Chef professionista</option>
                      <option value="press_critic">Critico / stampa di settore</option>
                    </select>
                  </div>
                </div>
                <button className="btn small primary" style={{ marginTop: 12 }} disabled={!accName.trim() || !accEmail.trim()} onClick={accredit}>
                  Richiedi accreditamento
                </button>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Accetta invito VIP nominativo</h3></div>
              <div className="panel-body">
                <div className="field">
                  <label htmlFor="invite-token">Token invito (dal link ricevuto)</label>
                  <input id="invite-token" value={inviteToken} onChange={(e) => setInviteToken(e.target.value)} placeholder="Token firmato" />
                </div>
                <button className="btn small" style={{ marginTop: 12 }} disabled={!inviteToken.trim()} onClick={acceptInvite}>
                  Accetta invito
                </button>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Prenotazione tavola stampa</h3></div>
              <div className="panel-body">
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="book-venue">Struttura</label>
                    <select id="book-venue" value={bookVenue} onChange={(e) => setBookVenue(e.target.value)}>
                      <option value="">Seleziona…</option>
                      {venues.map((v) => (
                        <option key={v.id} value={v.id}>{v.name} — {v.town}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="book-date">Data degustazione</label>
                    <input id="book-date" type="date" value={bookDate} onChange={(e) => setBookDate(e.target.value)} />
                  </div>
                </div>
                <button className="btn small primary" style={{ marginTop: 12 }} disabled={!bookVenue || !bookDate} onClick={bookTable}>
                  Richiedi degustazione
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function StampaPage() {
  return (
    <Suspense fallback={<div className="wrap section">Caricamento…</div>}>
      <StampaInner />
    </Suspense>
  );
}
