import Link from 'next/link';
import StatBars, { type StatBar } from '@/components/StatBars';
import TimelineMosaic from '@/components/TimelineMosaic';
import RecipeExplorer from '@/components/RecipeExplorer';
import { db } from '@/lib/store';
import { globalStats, leaderboard } from '@/lib/service';
import { PROVINCE_NAMES } from '@/lib/types';

export const dynamic = 'force-dynamic';

const CATEGORY_LABELS: Record<number, string> = {
  1: 'Cooking class',
  2: 'Tour della filiera',
  3: 'Weekend esperienziale',
  4: 'Itinerario inter-provinciale',
  5: 'Evento dal vivo',
};

export default function HomePage() {
  const state = db();
  const stats = globalStats(state);
  const board = leaderboard(state).slice(0, 5);
  const maxComposite = board[0]?.scores.composite ?? 1;

  const bars: StatBar[] = [
    { value: stats.votes, label: 'Voti validati', sub: 'giuria popolare', color: 'red', darkText: false, widthPct: 62 },
    { value: stats.validatedReferrals, label: 'Referral validati', sub: `K-factor ${stats.kFactor}`, color: 'yellow', darkText: true, widthPct: 78 },
    { value: stats.ugcVariations, label: 'Varianti Re-Cook UGC', sub: 'community chef', color: 'cyan', darkText: true, widthPct: 52 },
    { value: stats.vouchersIssued, label: 'Voucher emessi', sub: `${stats.vouchersRedeemed} riscattati`, color: 'green', darkText: true, widthPct: 58 },
    { value: stats.evaluations, label: 'Valutazioni tecniche', sub: 'stampa e chef pro', color: 'purple', darkText: false, widthPct: 44 },
    { value: stats.producers, label: 'Produttori marchigiani', sub: 'filiera mappata', color: 'orange', darkText: true, widthPct: 38 },
  ];

  return (
    <>
      {/* ── Hero ── */}
      <section className="hero">
        <div className="wrap">
          <span className="hero-kicker">Concorso regionale · 5 province · 12 ricette identitarie</span>
          <h1>
            Marche<br />
            <span className="outline">in Tavola</span>
          </h1>
          <p className="hero-sub">
            Vota le ricette dei ristoratori marchigiani, crea la tua variante Re-Cook,
            invita amici e opinion leader: ogni voto fa crescere la tua rete e sblocca
            premi veri — sconti, pernottamenti ed esperienze sul territorio.
          </p>
          <div className="hero-cta">
            <Link className="btn primary" href="#ricette">
              Vota ora <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn" href="/iscriviti">
              Registrati gratis
            </Link>
            <Link className="btn yellow" href="/referral">
              Invita amici e sblocca premi
            </Link>
          </div>
        </div>
      </section>

      {/* ── Barre statistiche ── */}
      <section className="section">
        <div className="wrap">
          <StatBars
            bars={bars}
            claim={['+5', 'Province', 'coinvolte', 'dal', 'Pesaro', 'ad Ascoli']}
          />
        </div>
      </section>

      {/* ── Timeline ingredienti ── */}
      <section className="timeline-band" id="ingredienti">
        <div className="wrap">
          <h2>Ingredienti nel tempo</h2>
          <p className="lede">
            La tavola marchigiana cambia dal 1987 a oggi: presidi Slow Food, DOP e IGP
            emergono, varietà locali scompaiono e vengono recuperate. Sposta gli anni
            per vedere quali ingredienti erano (e sono) sulla tavola delle Marche.
          </p>
          <TimelineMosaic />
        </div>
      </section>

      {/* ── Classifica ── */}
      <section className="section" id="classifica">
        <div className="wrap">
          <div className="section-head">
            <span className="tag">Punteggio composto</span>
            <h2>Classifica del concorso</h2>
            <p>
              Voti popolari, valutazioni tecniche di stampa e chef, varianti UGC e
              endorsement VIP: il punteggio composto premia chi coinvolge davvero la community.
            </p>
          </div>
          <div className="leaderboard">
            {board.map((row, i) => (
              <div className="lb-row" key={row.recipe.id}>
                <div className={`pos ${i === 0 ? 'first' : ''}`}>{i + 1}</div>
                <div>
                  <h4>{row.recipe.title}</h4>
                  <div className="sub">
                    {row.recipe.origin_town} · {PROVINCE_NAMES[row.recipe.province_origin]} ·{' '}
                    {state.venues.find((v) => v.id === row.recipe.venue_id)?.name}
                  </div>
                  <div className="lb-bar">
                    <div style={{ width: `${(row.scores.composite / maxComposite) * 100}%` }} />
                  </div>
                </div>
                <div className="lb-score">{row.scores.composite}</div>
                <Link className="btn small lb-link" href={`/ricetta/${row.recipe.id}`}>
                  Vota
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Ricette ── */}
      <section className="section" id="ricette" style={{ background: 'var(--paper-2)', borderTop: 'var(--border)', borderBottom: 'var(--border)' }}>
        <div className="wrap">
          <div className="section-head">
            <span className="tag">12 ricette non scontate</span>
            <h2>Le ricette in gara</h2>
            <p>
              Calcioni di Treia, stoccafisso anconetano, maccheroncini di Campofilone,
              chichì di Offida: dodici piatti identitari, filiera ingredienti mappata
              produttore per produttore.
            </p>
          </div>
          <RecipeExplorer />
        </div>
      </section>

      {/* ── Tier referral ── */}
      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <span className="tag">Referral multi-livello</span>
            <h2>Quattro livelli, premi veri</h2>
            <p>
              Non contano solo gli inviti diretti: conta l\u2019impatto a cascata e la
              qualità delle persone che porti nel concorso.
            </p>
          </div>
          <div className="tier-grid">
            <div className="tier-card" style={{ background: 'var(--cyan)' }}>
              <div className="t-num">L1</div>
              <h3>Votante Attivo</h3>
              <p>1 voto validato: medaglia digitale di partecipazione e link referral personale.</p>
              <div className="t-reward">Premio: medaglia + referral link</div>
            </div>
            <div className="tier-card" style={{ background: 'var(--yellow)' }}>
              <div className="t-num">L2</div>
              <h3>Ambasciatore del Gusto</h3>
              <p>5 amici invitati con almeno 1 voto validato ciascuno.</p>
              <div className="t-reward">Premio: voucher sconto 20% (QR)</div>
            </div>
            <div className="tier-card" style={{ background: 'var(--purple)', color: '#fff' }}>
              <div className="t-num">L3</div>
              <h3>Mecenate del Territorio</h3>
              <p>10 amici invitati con almeno 1 voto validato ciascuno.</p>
              <div className="t-reward">Premio: pernottamento gratuito (1 notte × 2)</div>
            </div>
            <div className="tier-card" style={{ background: 'var(--green)' }}>
              <div className="t-num">L4</div>
              <h3>Carismatico del Gusto</h3>
              <p>
                I tuoi amici invitano altri partecipanti (2° livello verificato) oppure
                tra i tuoi invitati c\u2019è un Opinion Leader o uno Chef professionista.
              </p>
              <div className="t-reward">Premio: moltiplicatore XP, degustazioni VIP, Hall of Fame</div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Esperienze ── */}
      <section className="section" id="esperienze" style={{ background: 'var(--olive)', borderTop: 'var(--border)' }}>
        <div className="wrap">
          <div className="section-head">
            <span className="tag">Funnel turistico</span>
            <h2>Dal voto all\u2019esperienza</h2>
            <p>
              Ogni azione digitale porta sul territorio: cooking class, tour della
              filiera, weekend esperienziali, itinerari inter-provinciali ed eventi dal vivo.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
            <Link className="btn primary" href="/itinerario">
              Genera il tuo itinerario <span aria-hidden="true">→</span>
            </Link>
            <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', alignSelf: 'center' }}>
              Una tappa per provincia, costruita sulle ricette che hai votato
            </span>
          </div>
          <div className="exp-grid">
            {state.experiences.map((e) => (
              <article key={e.id} className="exp-card">
                <div className="exp-cat">Categoria {e.category} · {CATEGORY_LABELS[e.category]}</div>
                <div className="exp-body">
                  <h3>{e.title}</h3>
                  <p>{e.description}</p>
                  <p style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase' }}>
                    Ricette collegate: {e.linked_recipe_ids.map((id) => state.recipes.find((r) => r.id === id)?.title).join(' · ')}
                  </p>
                </div>
                <div className="exp-foot">
                  <span className="exp-price">€{e.price_eur}</span>
                  <span className="exp-cap">
                    {e.booked}/{e.capacity} posti
                  </span>
                  <Link className="btn small primary" href={`/ricetta/${e.linked_recipe_ids[0]}`} style={{ marginLeft: 'auto' }}>
                    Prenota
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
