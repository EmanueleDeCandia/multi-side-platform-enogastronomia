'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import ReferralTracker from '@/components/ReferralTracker';
import NotificationCenter from '@/components/NotificationCenter';
import AccessPanel, { type AccountAccess } from '@/components/AccessPanel';
import ClaimPanel from '@/components/ClaimPanel';
import QrCode from '@/components/QrCode';
import { TIER_LABELS } from '@/lib/labels';
import type { Tier } from '@/lib/types';

interface MyVariation {
  id: string;
  title: string;
  base_recipe_id: string;
  likes: number;
  adopted_by_venue: boolean;
  created_at: string;
  author: { id: string; name: string } | null;
  base: { id: string; title: string } | null;
}

interface Accreditation {
  id: string;
  type: 'visitor' | 'showcooking' | 'popular_jury' | 'vip_guest';
  status: 'issued' | 'confirmed' | 'checked_in';
  payment_status: 'due' | 'paid';
  payment_method: 'online' | 'onsite';
  amount_eur: number;
  discount_eur: number;
  qr_token: string;
  created_at: string;
  confirmed_at: string | null;
  experience: { id: string; title: string; category: number } | null;
}

interface ProfileData {
  user: { id: string; name: string; email: string; role: string; status_tier: Tier | null; xp_points: number; referral_code: string };
  upline: { referrer: { name: string; role: string; status_tier: Tier | null } | null; edge: { status: string; created_at: string; validated_at: string | null } } | null;
  stats: { directValidated: number; depth2Validated: number; vipInNetwork: boolean; totalValidated: number };
  direct: Array<{ status: string; referred: { name: string; role: string } | null }>;
  depth2: Array<{ status: string; referred: { name: string; role: string } | null }>;
  vouchers: Array<{
    id: string;
    reward_type: string;
    qr_token: string;
    status: string;
    venue_id: string | null;
    expires_at?: string | null;
    used_on_booking_id?: string | null;
  }>;
  attribution?: { bookings: number; revenue: number; convertedInvites: number; conversionRate: number };
  claims?: Array<{
    edge_id: string;
    referred_name: string;
    status: 'pending' | 'validated';
    confirmed: boolean;
    has_activity: boolean;
    created_at: string;
  }>;
  badges: Array<{ id: string; code: string; label: string; type: string; verification_hash: string }>;
  access?: AccountAccess;
}

export default function ProfilePage() {
  const [data, setData] = useState<ProfileData | null>(null);
  const [variations, setVariations] = useState<MyVariation[]>([]);
  const [accreditations, setAccreditations] = useState<Accreditation[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api<ProfileData>('/api/referral/me')
      .then(setData)
      .catch((e: Error) => setError(e.message));
    api<{ variations: MyVariation[] }>('/api/ugc')
      .then((d) => setVariations(d.variations))
      .catch(() => {});
    api<{ accreditations: Accreditation[] }>('/api/accreditations')
      .then((d) => setAccreditations(d.accreditations))
      .catch(() => {});
  }, []);

  if (error) {
    return (
      <section className="section">
        <div className="wrap">
          <div className="notice err">{error}</div>
          <Link className="btn primary" href="/iscriviti">Registrati per vedere il profilo</Link>
        </div>
      </section>
    );
  }
  if (!data) return <section className="section"><div className="wrap">Caricamento profilo…</div></section>;

  const { user, stats, vouchers, badges } = data;

  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <span className="tag">Profilo pubblico</span>
          <h2>{user.name}</h2>
          <p>
            Ruolo: <b>{user.role.replace('_', ' ')}</b> · Status:{' '}
            <b>{user.status_tier ? TIER_LABELS[user.status_tier] : 'Non ancora votante'}</b> · {user.xp_points} XP
          </p>
        </div>

        <div className="two-col" style={{ marginBottom: 16 }}>
          <AccessPanel
            access={
              data.access ?? {
                admin: false,
                role: data.user.role,
                venues: [],
                capabilities: { globalMetrics: false, campaigns: [], venueDashboard: [], onsiteOperations: [] },
              }
            }
          />
          <div className="panel">
            <div className="panel-head"><h3>La tua rete in numeri</h3></div>
            <div className="panel-body">
              <div className="kv">
                <div><b>{stats.directValidated}</b><span>Inviti diretti validati</span></div>
                <div><b>{stats.depth2Validated}</b><span>Secondo livello</span></div>
                <div><b>{vouchers.length}</b><span>Premi nel portafoglio</span></div>
                <div><b>{badges.length}</b><span>Badge</span></div>
              </div>
              <p className="t-meta" style={{ marginTop: 10 }}>
                Il profilo mostra i tuoi dati. Le analitiche di piattaforma, le campagne e i budget
                sono nell’area riservata all’organizzazione.
              </p>
            </div>
          </div>
        </div>

        <div className="two-col">
          <div>
            <div className="panel">
              <div className="panel-head"><h3>Badge e certificati verificabili</h3></div>
              <div className="panel-body">
                {badges.length === 0 ? (
                  <div className="empty">Nessun badge: vota per sbloccare il primo</div>
                ) : (
                  <>
                    <div className="badge-grid">
                      {badges.map((b) => (
                        <span key={b.id} className={`badge-chip ${b.type === 'impact_distinction' ? 'impact' : b.type === 'verifiable_certificate' ? 'cert' : ''}`}>
                          {b.label}
                        </span>
                      ))}
                    </div>
                    <table className="table" style={{ marginTop: 16 }}>
                      <thead>
                        <tr><th>Codice</th><th>Tipo</th><th>Hash di verifica</th></tr>
                      </thead>
                      <tbody>
                        {badges.map((b) => (
                          <tr key={b.id}>
                            <td className="mono">{b.code}</td>
                            <td>{b.type}</td>
                            <td className="mono">{b.verification_hash}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Ricettario personale (Re-Cook)</h3></div>
              <div className="panel-body">
                {variations.filter((v) => v.author?.id === user.id).length === 0 ? (
                  <div className="empty">
                    Nessuna variante pubblicata: scegli una ricetta e reinterpretala in «Crea la tua variante»
                  </div>
                ) : (
                  variations
                    .filter((v) => v.author?.id === user.id)
                    .map((v) => (
                      <div className="cert-row" key={v.id}>
                        <div style={{ flex: 1, minWidth: 180 }}>
                          <b>{v.title}</b>
                          <div className="t-meta">
                            da «{v.base?.title ?? v.base_recipe_id}» · {v.likes} apprezzamenti ·{' '}
                            {new Date(v.created_at).toLocaleDateString('it-IT')}
                          </div>
                        </div>
                        {v.adopted_by_venue ? <span className="adopted-tag">Fuori-menu adottato</span> : null}
                        <Link className="btn small" href={`/ricetta/${v.base_recipe_id}`}>Apri</Link>
                      </div>
                    ))
                )}
                <p style={{ fontSize: 12, fontWeight: 700, marginTop: 12 }}>
                  Con 2 varianti pubbliche diventi <b>Community Chef</b>: il tuo ricettario è
                  pubblico e i ristoratori possono adottare le tue creazioni come fuori-menu.
                </p>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Accrediti evento</h3></div>
              <div className="panel-body">
                {accreditations.length === 0 ? (
                  <div className="empty">
                    Nessun QR di presenza: ogni prenotazione (evento o esperienza locale) emette un QR
                    per confermare la presenza e saldare alla presenza
                  </div>
                ) : (
                  accreditations.map((a) => (
                    <div className="cert-row" key={a.id}>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <b>{a.experience?.title ?? 'Evento'}</b>
                        <div className="t-meta">
                          {a.type === 'showcooking'
                            ? 'Showcooking'
                            : a.type === 'vip_guest'
                              ? 'Ospite VIP'
                              : a.type === 'popular_jury'
                                ? 'Giuria popolare'
                                : 'Ingresso prenotato'}{' '}
                          · {a.status === 'issued' ? 'da confermare' : a.status === 'confirmed' ? 'presenza confermata' : 'check-in effettuato'}
                          {' · '}
                          {a.payment_status === 'paid' ? `pagato € ${a.amount_eur}` : `€ ${a.amount_eur} da pagare alla presenza`}
                        </div>
                      </div>
                      <Link className="btn small" href={`/accredito/${encodeURIComponent(a.qr_token)}`}>
                        {a.status === 'issued' ? 'Conferma presenza' : 'Apri QR'}
                      </Link>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="panel" id="comunicazioni">
              <div className="panel-head"><h3>Comunicazioni e notifiche</h3></div>
              <div className="panel-body">
                <p style={{ fontSize: 12, fontWeight: 700 }}>
                  Qui vedi le email transazionali collegate al tuo account: claim ricevuti,
                  inviti validati, premi emessi o in scadenza, prenotazioni. Ogni invio è
                  tracciato e puoi governare le categorie.
                </p>
                <NotificationCenter />
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Attribuzione, claim e fatturato</h3></div>
              <div className="panel-body">
                {data.attribution ? (
                  <div className="kv" style={{ marginBottom: 12 }}>
                    <div><b>{data.attribution.bookings}</b><span>Prenotazioni attribuite</span></div>
                    <div><b>€ {data.attribution.revenue}</b><span>Fatturato attribuito</span></div>
                    <div><b>{data.attribution.conversionRate}%</b><span>Conversione</span></div>
                  </div>
                ) : null}
                <ClaimPanel
                  hasReferrer={Boolean(data.upline)}
                  claims={data.claims ?? []}
                  onChanged={() => api<ProfileData>('/api/referral/me').then(setData).catch(() => {})}
                />
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Portafoglio voucher QR</h3></div>
              <div className="panel-body">
                {vouchers.length === 0 ? (
                  <div className="empty">Nessun voucher: raggiungi 5 amici validati per lo sconto 20%</div>
                ) : (
                  vouchers.map((v) => (
                    <div key={v.id} className={`voucher-card ${v.status === 'redeemed' ? 'redeemed' : ''}`}>
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div className="v-type">
                          {v.reward_type === 'discount_20_percent' ? 'Sconto 20%' : 'Pernottamento gratuito'}
                        </div>
                        <div className="v-meta">
                          Stato:{' '}
                          {v.status === 'issued'
                            ? 'disponibile'
                            : v.status === 'redeemed'
                              ? v.used_on_booking_id
                                ? 'utilizzato in prenotazione'
                                : 'riscattato in struttura'
                              : 'scaduto'}
                          {' · '}
                          {v.venue_id ? 'Struttura specifica' : 'Circuito regionale'}
                          {v.expires_at ? ` · scade il ${new Date(v.expires_at).toLocaleDateString('it-IT')}` : ''}
                        </div>
                        <div className="mono" style={{ marginTop: 6 }}>{v.qr_token.slice(0, 40)}…</div>
                      </div>
                      {v.status === 'issued' ? (
                        <QrCode value={`/v/${encodeURIComponent(v.qr_token)}`} size={96} label="Mostra in cassa" />
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>La tua rete di invitati</h3></div>
              <div className="panel-body">
                <div className="kv" style={{ marginBottom: 14 }}>
                  <div className="kv-box"><b>{stats.directValidated}</b><span>Diretti validati</span></div>
                  <div className="kv-box"><b>{stats.depth2Validated}</b><span>Secondo livello</span></div>
                  <div className="kv-box"><b>{stats.vipInNetwork ? 'Sì' : 'No'}</b><span>VIP/Chef in rete</span></div>
                  <div className="kv-box"><b>{stats.totalValidated}</b><span>Totale validati</span></div>
                </div>
                <table className="table">
                  <thead>
                    <tr><th>Invitato</th><th>Ruolo</th><th>Stato</th><th>Livello</th></tr>
                  </thead>
                  <tbody>
                    {data.direct.map((d, i) => (
                      <tr key={i}>
                        <td>{d.referred?.name ?? '—'}</td>
                        <td>{d.referred?.role ?? '—'}</td>
                        <td>{d.status}</td>
                        <td>1°</td>
                      </tr>
                    ))}
                    {data.depth2.map((d, i) => (
                      <tr key={`d2-${i}`}>
                        <td>{d.referred?.name ?? '—'}</td>
                        <td>{d.referred?.role ?? '—'}</td>
                        <td>{d.status}</td>
                        <td>2°</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div>
            <ReferralTracker />
            <div className="panel" style={{ marginTop: 22 }}>
              <div className="panel-head"><h3>Catena di attribuzione</h3></div>
              <div className="panel-body">
                {data.upline ? (
                  <p style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>
                    Sei entrato grazie a <b>{data.upline.referrer?.name ?? 'un utente'}</b> ·
                    invito {data.upline.edge.status === 'validated' ? 'validato' : 'in attesa'}
                    {' '}del {new Date(data.upline.edge.created_at).toLocaleDateString('it-IT')}
                  </p>
                ) : (
                  <p style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>Ingresso spontaneo, nessun referrer.</p>
                )}
                <Link className="btn small primary" href="/referral" style={{ marginTop: 12 }}>
                  Apri referral hub
                </Link>
              </div>
            </div>
            <div className="panel" style={{ marginTop: 22 }}>
              <div className="panel-head"><h3>Azioni rapide</h3></div>
              <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Link className="btn small" href="/#ricette">Vota una ricetta</Link>
                <Link className="btn small" href="/#esperienze">Prenota un\u2019esperienza</Link>
                <Link className="btn small" href="/itinerario">Genera il tuo itinerario</Link>
                <a className="btn small" href="#comunicazioni">Controlla le comunicazioni</a>
                <Link className="btn small" href="/stampa">Sei stampa o chef? Accreditati</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
