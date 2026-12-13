import Link from 'next/link';
import { db } from '@/lib/store';
import { verifyToken } from '@/lib/domain';
import { PROVINCE_NAMES } from '@/lib/types';
import TableAttribution from '@/components/TableAttribution';

export const dynamic = 'force-dynamic';

interface Payload {
  kind: string;
  qr_id?: string;
  venue_id?: string;
  recipe_id?: string | null;
}

export default async function TableQrPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const decoded = decodeURIComponent(token);
  const payload = verifyToken<Payload & Record<string, unknown>>(decoded);
  const state = db();

  if (!payload || payload.kind !== 'table_qr') {
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: 700 }}>
          <div className="section-head">
            <span className="tag">QR tavolo</span>
            <h2>QR non valido</h2>
          </div>
          <div className="notice err">
            Il codice scansionato non è stato emesso dalla piattaforma o è stato manomesso.
            Chiedi al personale di sala un QR aggiornato.
          </div>
          <Link className="btn" href="/">Torna alla home</Link>
        </div>
      </section>
    );
  }

  const qr = state.tableQrs.find((q) => q.id === payload.qr_id) ?? null;
  const venue = state.venues.find((v) => v.id === (payload.venue_id ?? qr?.venue_id)) ?? null;
  const recipes = qr?.recipe_id
    ? state.recipes.filter((r) => r.id === qr.recipe_id)
    : state.recipes.filter((r) => r.venue_id === venue?.id);

  return (
    <>
      <section className="referral-hero">
        <div className="wrap">
          <span className="hero-kicker">QR on-premise · {qr?.label ?? 'Tavolo'}</span>
          <h1>
            Vota<br />
            <span className="outline">dal tavolo</span>
          </h1>
          <p className="hero-sub">
            {venue ? `${venue.name} · ${venue.town} (${venue.province})` : 'Struttura aderente al concorso'}.
            Scansiona, vota in due tap ed entra nel funnel referral: sblocchi la medaglia di
            partecipazione e il tuo link personale.
          </p>
          <div className="hero-cta">
            {recipes[0] ? (
              <Link className="btn primary" href={`/ricetta/${recipes[0].id}`}>
                Vota {recipes[0].title} <span aria-hidden="true">→</span>
              </Link>
            ) : null}
            <Link className="btn" href="/iscriviti">Registrati (10 secondi)</Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <TableAttribution tableToken={decoded} />
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <span className="tag">Ricette di questa struttura</span>
            <h2>Scegli il piatto</h2>
          </div>
          <div className="grid-recipes">
            {recipes.map((r) => (
              <article className="recipe-card" key={r.id}>
                <div className="rc-top">
                  <h3>{r.title}</h3>
                  <div className="rc-origin">{r.origin_town} · {PROVINCE_NAMES[r.province_origin]}</div>
                </div>
                <div className="rc-body">
                  <p className="rc-story">{r.story.slice(0, 150)}…</p>
                </div>
                <div className="rc-foot">
                  <Link className="btn small primary" href={`/ricetta/${r.id}`}>Apri e vota</Link>
                </div>
              </article>
            ))}
          </div>
          {recipes.length === 0 ? <div className="empty">Nessuna ricetta collegata a questo QR</div> : null}
        </div>
      </section>
    </>
  );
}
