import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/store';
import { computeReferralStats, normalizeReferralCode } from '@/lib/domain';
import {
  CAMPAIGN_KIND_LABELS,
  campaignAcceptsInvites,
  findCampaign,
  usersById,
} from '@/lib/service';
import { TIER_LABELS } from '@/lib/labels';
import { PROVINCE_NAMES } from '@/lib/types';
import type { Campaign, DbState, User } from '@/lib/types';
import CampaignVariantBanner from '@/components/CampaignVariantBanner';

export const dynamic = 'force-dynamic';

type Resolved =
  | { kind: 'user'; user: User; stats: ReturnType<typeof computeReferralStats>; state: DbState }
  | { kind: 'campaign'; campaign: Campaign; state: DbState };

/** Un codice può essere personale (invito) oppure dedicato a una campagna. */
async function resolveInvite(rawCode: string): Promise<Resolved | null> {
  const state = db();
  const code = normalizeReferralCode(decodeURIComponent(rawCode));
  if (!code) return null;
  const user = state.users.find((u) => normalizeReferralCode(u.referral_code) === code);
  if (user) {
    return {
      kind: 'user',
      user,
      stats: computeReferralStats(user.id, state.referralEdges, usersById(state)),
      state,
    };
  }
  const campaign = findCampaign(state, code);
  if (campaign) return { kind: 'campaign', campaign, state };
  return null;
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const found = await resolveInvite(code);
  if (!found) return { title: 'Invito non trovato — Marche in Tavola' };
  if (found.kind === 'campaign') {
    const { campaign } = found;
    return {
      title: `${campaign.name} — Marche in Tavola`,
      description: `${CAMPAIGN_KIND_LABELS[campaign.kind]} · codice campagna ${campaign.code}. Partecipa al concorso enogastronomico delle Marche e sblocca il premio di benvenuto.`,
      openGraph: {
        title: campaign.name,
        description: `Campagna ${campaign.code} su Marche in Tavola`,
        type: 'website',
      },
    };
  }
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
  const found = await resolveInvite(code);
  if (!found) notFound();

  const { state } = found;

  const topRecipes = [...state.recipes]
    .slice(0, 3)
    .map((r) => ({ id: r.id, title: r.title, town: r.origin_town, province: r.province_origin }));

  if (found.kind === 'campaign') {
    const { campaign } = found;
    const venue = campaign.venue_id ? state.venues.find((v) => v.id === campaign.venue_id) ?? null : null;
    const live = campaignAcceptsInvites(campaign);
    const variantA = campaign.experiment?.variants.A ?? null;
    const fallbackHeadline =
      variantA?.headline ?? 'Entra nel concorso, vota le ricette delle Marche e sblocca il premio di benvenuto.';
    const fallbackPct = variantA?.welcome_pct ?? 10;
    return (
      <>
        <section className="referral-hero">
          <div className="wrap">
            <span className="hero-kicker">
              Campagna · codice {campaign.code} · {CAMPAIGN_KIND_LABELS[campaign.kind]}
            </span>
            <h1>
              {campaign.name}
              <br />
              <span className="outline">{venue ? venue.name : 'ti aspetta'}</span>
            </h1>
            {/* MF-12: copy e premio mostrati secondo la variante A/B assegnata */}
            <CampaignVariantBanner
              campaignId={campaign.id}
              fallbackHeadline={fallbackHeadline}
              fallbackPct={fallbackPct}
            />
            <div className="hero-cta">
              <Link className="btn primary" href={`/iscriviti?ref=${campaign.code}`}>
                Partecipa con il codice {campaign.code} <span aria-hidden="true">→</span>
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
              <div className="panel-head"><h3>Come funziona questo codice</h3></div>
              <div className="panel-body">
                {!live ? (
                  <div className="notice err" style={{ marginBottom: 12 }}>
                    La campagna non è attiva o è fuori dalla sua finestra: il codice resta
                    riconoscibile, ma i premi non vengono emessi finché non riapre.
                  </div>
                ) : null}
                <ol className="steps">
                  <li><b>Ti registri con il codice {campaign.code}.</b> L’attribuzione va alla campagna, non a un singolo invitante.</li>
                  <li><b>Voti una ricetta o pubblichi una variante.</b> Solo allora l’invito è validato e il premio di benvenuto viene emesso.</li>
                  <li><b>Il premio è finanziato dalla campagna.</b> Resta valido finché la campagna ha cap premi e budget sconti disponibili.</li>
                  <li><b>Sei in struttura?</b> Puoi farti attribuire anche al tavolo, con il PIN giornaliero dello staff.</li>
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

  const { user, stats } = found;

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
