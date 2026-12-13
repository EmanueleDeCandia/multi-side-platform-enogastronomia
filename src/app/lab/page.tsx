'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

interface Flag {
  key: string;
  enabled: boolean;
  variant: string;
  description: string;
}

interface Stats {
  votes: number;
  ugcVariations: number;
  vouchersIssued: number;
  vouchersRedeemed: number;
  validatedReferrals: number;
  activeUsers: number;
  kFactor: number;
  vipInvites: number;
  evaluations: number;
  experiences: number;
}

export default function LabPage() {
  const [flags, setFlags] = useState<Flag[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    api<{ flags: Flag[] }>('/api/lab/flags').then((d) => setFlags(d.flags)).catch(() => {});
    api<{ stats: Stats }>('/api/stats').then((d) => setStats(d.stats)).catch(() => {});
  };

  useEffect(load, []);

  const toggle = async (flag: Flag) => {
    await api(`/api/lab/flags`, { method: 'POST', body: JSON.stringify({ key: flag.key, enabled: !flag.enabled }) });
    setMsg(`Flag ${flag.key} ${!flag.enabled ? 'attivato' : 'disattivato'}.`);
    load();
  };

  const setVariant = async (flag: Flag, variant: string) => {
    await api(`/api/lab/flags`, { method: 'POST', body: JSON.stringify({ key: flag.key, variant }) });
    setMsg(`Variante ${flag.key} impostata a ${variant}.`);
    load();
  };

  const redemptionRate = stats && stats.vouchersIssued > 0 ? Math.round((stats.vouchersRedeemed / stats.vouchersIssued) * 100) : 0;

  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <span className="tag">Build · Measure · Learn</span>
          <h2>Laboratorio Lean Startup</h2>
          <p>
            Feature flag e A/B testing su onboarding, soglie di gamification e CTA
            turistiche; metriche virali e di riscatto in tempo reale.
          </p>
        </div>

        {msg ? <div className="notice ok">{msg}</div> : null}

        {stats ? (
          <div className="kv" style={{ marginBottom: 24 }}>
            <div className="kv-box"><b>{stats.kFactor}</b><span>K-factor virale</span></div>
            <div className="kv-box"><b>{stats.validatedReferrals}</b><span>Referral validati</span></div>
            <div className="kv-box"><b>{stats.activeUsers}</b><span>Utenti attivi</span></div>
            <div className="kv-box"><b>{redemptionRate}%</b><span>Redemption voucher</span></div>
            <div className="kv-box"><b>{stats.vipInvites}</b><span>Inviti VIP</span></div>
            <div className="kv-box"><b>{stats.evaluations}</b><span>Valutazioni tecniche</span></div>
          </div>
        ) : null}

        <div className="panel">
          <div className="panel-head"><h3>Feature flag attivi</h3></div>
          <div className="panel-body">
            <table className="table">
              <thead>
                <tr><th>Chiave</th><th>Descrizione</th><th>Stato</th><th>Variante A/B</th><th>Azione</th></tr>
              </thead>
              <tbody>
                {flags.map((f) => (
                  <tr key={f.key}>
                    <td className="mono">{f.key}</td>
                    <td>{f.description}</td>
                    <td><b>{f.enabled ? 'ON' : 'OFF'}</b></td>
                    <td>
                      <button className="btn small" onClick={() => setVariant(f, 'A')} style={{ marginRight: 6 }}>A</button>
                      <button className="btn small" onClick={() => setVariant(f, 'B')}>B</button>
                      <span style={{ marginLeft: 8, fontWeight: 800 }}>{f.variant}</span>
                    </td>
                    <td>
                      <button className="btn small" onClick={() => toggle(f)}>
                        {f.enabled ? 'Disattiva' : 'Attiva'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head"><h3>Esperimenti in corso</h3></div>
          <div className="panel-body">
            <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, fontWeight: 600, lineHeight: 1.8 }}>
              <li><b>CTA prenotazione (A/B):</b> variante A = bottone blu diretto; variante B = bottone con prezzo e posti residui in evidenza. Metrica: redemption rate e conversioni prenotazione.</li>
              <li><b>Tracker referral v2:</b> barre di avanzamento X/5 e X/10 contro lista testuale. Metrica: K-factor e activation rate.</li>
              <li><b>Menu Lab:</b> test di nuove ricette e abbinamenti prima dell\u2019inserimento stabile in menu. Metrica: voti Menu Lab e varianti UGC generate.</li>
              <li><b>Micro-survey post-voto:</b> 1 clic su driver di scelta (territorio, DOP/IGP, storia, consiglio, esperienza). Metrica: distribuzione risposte per dashboard strutture.</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
