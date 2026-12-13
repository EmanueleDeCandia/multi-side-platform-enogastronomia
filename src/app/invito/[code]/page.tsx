import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/store';
import { computeReferralStats } from '@/lib/domain';
import { usersById } from '@/lib/service';
import { TIER_LABELS } from '@/lib/labels';
import { PROVINCE_NAMES } from '@/lib/types';

export const dynamic = 'force-dynamic';

async function inviter(code: string) {
  const state = db();
  const user = state.users.find((u) => u.referral_code.toUpperCase() === code.toUpperCase());
  if (!user) return null;
  const stats = computeReferralStats(user.id, state.referralEdges, usersById(state));
  return { user, stats, state };
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const found = await inviter(code);
  if (!found) return { title: 'Invito non trovato — Marche in Tavola' };
  const tier = found.user.status_tier ? TIER_LABELS[found.user.status_tier] : 'Votante';
  return {
    title: `${found.user.name} ti invita a votare le ricette delle Marche`,
    description: `${tier} · ${found.stats.directValidated} amici già coinvolti. Entra nel concorso enogastronomico delle Marche: vota le 12 ricette identitarie, proponi la tua variante e sblocca premi.`,
    openGraph: {
      title: `${found.user.name} ti invita su Marche in Tavola`,
      description: `Concorso enogastronomico delle Marche · referral ${found.user.referral_code}`,
      type: 'website',
    },
  };
}

export default async function InviteLandingPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = await inviter(code);
  if (!found) notFound();
  const { user, stats, state } = found;

  const topRecipes = [...state.recipes]
    .slice(0, 3)
    .map((r) => ({ id: r.id, title: r.title, town: r.origin_town, province: r.province_origin }));

  return (
    <>
      <section className="referral-hero">
        <div className="wrap">
          <span className="hero-kicker">Invito nominativo · codice {user.referral_code}</span>
          <h1>
            {user.name}
            <br />
            <span className="outline">ti invita</span>
          </h1>
          <p className="hero-sub">
            Entra nel concorso enogastronomico delle Marche: vota le ricette dei
            ristoratori, proponi la tua variante e sblocca sconti, pernottamenti ed
            esperienze sul territorio.
          </p>
          <div className="referral-badges" style={{ marginBottom: 18 }}>
            <span className="mode-tag" style={{ background: '#fff' }}>
              {user.status_tier ? TIER_LABELS[user.status_tier] : 'Voce della community'}
            </span>
            <span className="mode-tag" style={{ background: 'var(--yellow)' }}>
              {stats.directValidated} amici validati
            </span>
            <span className="mode-tag" style={{ background: 'var(--cyan)' }}>
              {stats.depth2Validated} al 2° livello
            </span>
          </div>
          <div className="hero-cta">
            <Link className="btn primary" href={`/iscriviti?ref=${user.referral_code}`}>
              Accetta l&apos;invito e registrati <span aria-hidden="true">→</span>
            </Link>
            <Link className="btn" href="/#ricette">
              Guarda prima le ricette
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap two-col">
          <div className="panel">
            <div className="panel-head"><h3>Cosa succede quando accetti</h3></div>
            <div className="panel-body">
              <ol className="steps">
                <li><b>Registrazione collegata al codice {user.referral_code}.</b> Il tuo invito è tracciato con un token firmato.</li>
                <li><b>Voti una ricetta o pubblichi una variante.</b> Solo allora il referral diventa validato e conta per i premi.</li>
                <li><b>Sblocchi la medaglia e il tuo link.</b> Inviti a tua volta: 5 amici validati = sconto 20%, 10 = pernottamento gratuito.</li>
                <li><b>Porti un Opinion Leader o Chef pro?</b> Diventi Carismatico del Gusto con XP moltiplicati e accesso VIP agli eventi.</li>
              </ol>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h3>Ricette da votare</h3></div>
            <div className="panel-body">
              {topRecipes.map((r) => (
                <div className="cert-row" key={r.id}>
                  <div style={{ flex: 1 }}>
                    <b>{r.title}</b>
                    <div className="t-meta">{r.town} · {PROVINCE_NAMES[r.province]}</div>
                  </div>
                  <Link className="btn small" href={`/ricetta/${r.id}`}>Apri</Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
