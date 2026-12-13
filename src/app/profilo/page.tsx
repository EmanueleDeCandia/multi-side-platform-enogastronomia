'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';
import ReferralTracker from '@/components/ReferralTracker';
import QrCode from '@/components/QrCode';
import { TIER_LABELS } from '@/lib/labels';
import type { Tier } from '@/lib/types';

interface ProfileData {
  user: { name: string; email: string; role: string; status_tier: Tier | null; xp_points: number; referral_code: string };
  stats: { directValidated: number; depth2Validated: number; vipInNetwork: boolean; totalValidated: number };
  direct: Array<{ status: string; referred: { name: string; role: string } | null }>;
  depth2: Array<{ status: string; referred: { name: string; role: string } | null }>;
  vouchers: Array<{ id: string; reward_type: string; qr_token: string; status: string; venue_id: string | null }>;
  badges: Array<{ id: string; code: string; label: string; type: string; verification_hash: string }>;
}

export default function ProfilePage() {
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<ProfileData>('/api/referral/me')
      .then(setData)
      .catch((e: Error) => setError(e.message));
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
                          Stato: {v.status} · {v.venue_id ? 'Struttura specifica' : 'Circuito regionale'}
                        </div>
                        <div className="mono" style={{ marginTop: 6 }}>{v.qr_token.slice(0, 40)}…</div>
                      </div>
                      {v.status === 'issued' ? <QrCode value={v.qr_token} size={96} label="Mostra in cassa" /> : null}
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
              <div className="panel-head"><h3>Azioni rapide</h3></div>
              <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Link className="btn small" href="/#ricette">Vota una ricetta</Link>
                <Link className="btn small" href="/#esperienze">Prenota un\u2019esperienza</Link>
                <Link className="btn small" href="/stampa">Sei stampa o chef? Accreditati</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
