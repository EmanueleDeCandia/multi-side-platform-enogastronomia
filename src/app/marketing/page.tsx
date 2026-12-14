'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client';
import CampaignExperimentPanel, { type ExperimentSummary } from '@/components/CampaignExperimentPanel';

interface ChannelRow {
  channel: string;
  invites: number;
  validated: number;
  bookings: number;
  convertedInvites: number;
  revenue: number;
  conversionRate: number;
}

interface CampaignRow {
  id: string;
  code: string;
  name: string;
  kind: string;
  kind_label: string;
  state: 'active' | 'paused' | 'ended' | 'exhausted';
  referrer: { id: string; name: string } | null;
  invites: number;
  validated: number;
  bookings: number;
  revenue: number;
  conversionRate: number;
  rewardIssued: number;
  rewardCap: number;
  budgetEur: number;
  budgetUsed: number;
  budgetLeft: number;
  ends_at: string;
  experiment?: ExperimentSummary | null;
}

interface Metrics {
  channels: ChannelRow[];
  campaigns: CampaignRow[];
  campaignTotals: {
    invites: number;
    validated: number;
    bookings: number;
    revenue: number;
    rewardIssued: number;
    budgetEur: number;
    budgetUsed: number;
  };
  series: Array<{ date: string; invites: number; validated: number; bookings: number }>;
  email: { total: number; queued: number; sent: number; suppressed: number };
  events: {
    total: number;
    byType: Record<string, number>;
    recent: Array<{ type: string; at: string; channel: string | null; code: string | null }>;
  };
  funnel: {
    invites: number;
    validated: number;
    converted: number;
    bookings: number;
    rewardIssued: number;
    rewardUsed: number;
  };
  totals: {
    invites: number;
    validated: number;
    bookings: number;
    revenue: number;
    validationRate: number;
    conversionRate: number;
    kFactor: number;
  };
}

const CHANNEL_LABEL: Record<string, string> = {
  link: 'Link condiviso',
  manual: 'Codice digitato',
  claim: 'Claim post-iscrizione',
  staff: 'In presenza (tavolo/staff)',
  'n/d': 'Non tracciato',
};

const EVENT_LABEL: Record<string, string> = {
  register_with_code: 'Iscrizione con codice',
  code_invalid: 'Codice errato',
  claim_submitted: 'Claim inviato',
  claim_confirmed: 'Claim confermato',
  referral_validated: 'Referral validato',
  voucher_issued: 'Premio emesso',
  voucher_redeemed: 'Premio usato',
  voucher_expired: 'Premio scaduto',
  booking_created: 'Prenotazione',
  booking_attributed: 'Prenotazione attribuita',
  email_queued: 'Email in coda',
  email_sent: 'Email inviata',
  email_suppressed: 'Email non inviata (opt-out)',
  campaign_created: 'Campagna creata',
  campaign_updated: 'Campagna aggiornata',
  campaign_cap_reached: 'Cap premi raggiunto',
  campaign_budget_exhausted: 'Budget campagna esaurito',
};

const CAMPAIGN_STATE: Record<string, string> = {
  active: 'Attiva',
  paused: 'In pausa',
  ended: 'Conclusa',
  exhausted: 'Esaurita',
};

const fmtDate = (iso: string) => new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function MarketingPage() {
  const [data, setData] = useState<Metrics | null>(null);
  const [error, setError] = useState('');
  const [channel, setChannel] = useState<string>('all');
  const [campaignId, setCampaignId] = useState<string>('all');

  const loadMetrics = useCallback(() => {
    api<{ metrics: Metrics }>('/api/referral/metrics')
      .then((d) => setData(d.metrics))
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(loadMetrics, [loadMetrics]);

  const maxSeries = useMemo(() => {
    if (!data) return 1;
    return Math.max(1, ...data.series.map((s) => Math.max(s.invites, s.validated, s.bookings)));
  }, [data]);

  if (error) {
    const reserved = /riservat|organizzazione/i.test(error);
    return (
      <section className="section">
        <div className="wrap">
          <div className="section-head">
            <span className="tag">{reserved ? 'Area riservata' : 'Accesso'}</span>
            <h2>Dashboard marketing</h2>
            <p>
              {reserved
                ? 'Funnel, fatturato attribuito e budget delle campagne sono riservati all’organizzazione. Le strutture vedono i propri numeri nella dashboard struttura; gli utenti vedono le proprie metriche nel profilo.'
                : 'Per vedere le metriche serve un account.'}
            </p>
          </div>
          {!reserved ? <div className="notice err">{error}</div> : null}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn primary" href="/profilo">Vai al tuo profilo</Link>
            <Link className="btn" href="/referral">Hub referral</Link>
            {!reserved ? <Link className="btn" href="/iscriviti">Registrati</Link> : null}
          </div>
        </div>
      </section>
    );
  }
  if (!data) return <section className="section"><div className="wrap">Carico le metriche…</div></section>;

  const selected = channel === 'all' ? null : data.channels.find((c) => c.channel === channel) ?? null;
  const campaign = campaignId === 'all' ? null : data.campaigns.find((c) => c.id === campaignId) ?? null;
  const totals = campaign
    ? {
        invites: campaign.invites,
        validated: campaign.validated,
        bookings: campaign.bookings,
        revenue: campaign.revenue,
        conversionRate: campaign.conversionRate,
      }
    : selected
      ? {
          invites: selected.invites,
          validated: selected.validated,
          bookings: selected.bookings,
          revenue: selected.revenue,
          conversionRate: selected.conversionRate,
        }
      : data.totals;

  return (
    <section className="section">
      <div className="wrap">
        <div className="section-head">
          <span className="tag">Dashboard marketing · dati aggregati, nessun dato personale</span>
          <h2>Attribuzione e conversioni</h2>
          <p>
            Dal codice al fatturato: inviti, validazioni, prenotazioni attribuite e premi.
            Filtra per canale per capire dove nascono le conversioni, anche in presenza.
          </p>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 16 }}>
          <div className="kv-box"><b>{totals.invites}</b><span>Inviti</span></div>
          <div className="kv-box"><b>{totals.validated}</b><span>Validati</span></div>
          <div className="kv-box"><b>{totals.bookings}</b><span>Prenotazioni attribuite</span></div>
          <div className="kv-box"><b>€ {totals.revenue}</b><span>Fatturato attribuito</span></div>
          <div className="kv-box"><b>{totals.conversionRate}%</b><span>Conversione inviti</span></div>
          <div className="kv-box"><b>{data.totals.kFactor}</b><span>K-factor</span></div>
        </div>

        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head"><h3>Per canale</h3></div>
          <div className="panel-body">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button
                className={`btn small ${channel === 'all' ? 'primary' : ''}`}
                onClick={() => setChannel('all')}
              >
                Tutti
              </button>
              {data.channels.map((c) => (
                <button
                  key={c.channel}
                  className={`btn small ${channel === c.channel ? 'primary' : ''}`}
                  onClick={() => setChannel(c.channel)}
                >
                  {CHANNEL_LABEL[c.channel] ?? c.channel} · {c.invites}
                </button>
              ))}
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Canale</th>
                  <th>Inviti</th>
                  <th>Validati</th>
                  <th>Inviti convertiti</th>
                  <th>Prenotazioni</th>
                  <th>€ attribuiti</th>
                  <th>Conversione</th>
                </tr>
              </thead>
              <tbody>
                {data.channels.map((c) => (
                  <tr key={c.channel}>
                    <td><b>{CHANNEL_LABEL[c.channel] ?? c.channel}</b></td>
                    <td>{c.invites}</td>
                    <td>{c.validated}</td>
                    <td>{c.convertedInvites}</td>
                    <td>{c.bookings}</td>
                    <td>€ {c.revenue}</td>
                    <td>{c.conversionRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head"><h3>Per campagna</h3></div>
          <div className="panel-body">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button
                className={`btn small ${campaignId === 'all' ? 'primary' : ''}`}
                onClick={() => setCampaignId('all')}
              >
                Tutte le campagne
              </button>
              {data.campaigns.map((c) => (
                <button
                  key={c.id}
                  className={`btn small ${campaignId === c.id ? 'primary' : ''}`}
                  onClick={() => setCampaignId(c.id)}
                >
                  {c.code} · {c.name}
                </button>
              ))}
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Campagna</th>
                  <th>Codice</th>
                  <th>Inviti</th>
                  <th>Validati</th>
                  <th>Pren.</th>
                  <th>€ attribuiti</th>
                  <th>Premi / cap</th>
                  <th>Budget</th>
                  <th>A/B</th>
                  <th>Stato</th>
                </tr>
              </thead>
              <tbody>
                {data.campaigns.map((c) => {
                  const pct = c.budgetEur > 0 ? Math.min(100, Math.round((c.budgetUsed / c.budgetEur) * 100)) : 0;
                  return (
                    <tr key={c.id}>
                      <td>
                        <b>{c.name}</b>
                        <div className="t-meta">{c.kind_label} · ref. {c.referrer?.name ?? '—'}</div>
                      </td>
                      <td className="mono">{c.code}</td>
                      <td>{c.invites}</td>
                      <td>{c.validated}</td>
                      <td>{c.bookings}</td>
                      <td>€ {c.revenue}</td>
                      <td>{c.rewardIssued} / {c.rewardCap}</td>
                      <td>
                        <div className="t-meta">€ {c.budgetUsed} / {c.budgetEur}</div>
                        <div style={{ height: 8, background: 'var(--paper-2)', border: '2px solid var(--ink)', marginTop: 2 }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: pct >= 90 ? 'var(--red)' : 'var(--cyan)' }} />
                        </div>
                      </td>
                      <td>
                        {c.experiment ? (
                          <div className="t-meta">
                            <b>
                              {c.experiment.status === 'ended'
                                ? `Concluso · ${c.experiment.winner ?? '—'}`
                                : c.experiment.status === 'paused'
                                  ? 'In pausa'
                                  : 'In corso'}
                            </b>
                            <br />
                            conf. {c.experiment.confidence}%
                            {c.experiment.lift_pct !== null ? ` · lift ${c.experiment.lift_pct}%` : ''}
                          </div>
                        ) : (
                          <span className="t-meta">—</span>
                        )}
                      </td>
                      <td>{CAMPAIGN_STATE[c.state] ?? c.state}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {data.campaigns.length === 0 ? (
              <div className="empty">Nessuna campagna: creala dalla dashboard della struttura.</div>
            ) : null}
            <div className="t-meta" style={{ marginTop: 8 }}>
              Totale campagne: {data.campaignTotals.invites} inviti · {data.campaignTotals.validated} validati ·{' '}
              {data.campaignTotals.bookings} prenotazioni · € {data.campaignTotals.revenue} attribuiti ·{' '}
              budget usato € {data.campaignTotals.budgetUsed} su € {data.campaignTotals.budgetEur}.
            </div>
            {campaign ? (
              <div style={{ marginTop: 16, borderTop: '2px solid var(--ink)', paddingTop: 16 }}>
                <h4 style={{ marginBottom: 8 }}>Esperimento A/B · {campaign.name}</h4>
                <CampaignExperimentPanel
                  campaignId={campaign.id}
                  campaignName={campaign.name}
                  onChanged={loadMetrics}
                />
              </div>
            ) : (
              <div className="t-meta" style={{ marginTop: 8 }}>
                Seleziona una campagna qui sopra per gestire il suo esperimento A/B.
              </div>
            )}
          </div>
        </div>

        <div className="two-col">
          <div className="panel">
            <div className="panel-head"><h3>Funnel</h3></div>
            <div className="panel-body">
              {[
                ['Inviti', data.funnel.invites],
                ['Validati', data.funnel.validated],
                ['Inviti convertiti', data.funnel.converted],
                ['Prenotazioni', data.funnel.bookings],
              ].map(([label, value]) => {
                const max = Math.max(1, data.funnel.invites);
                return (
                  <div key={String(label)} style={{ marginBottom: 10 }}>
                    <div className="t-meta" style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>{label}</span>
                      <b>{value}</b>
                    </div>
                    <div style={{ height: 10, background: 'var(--paper-2)', border: '2px solid var(--ink)' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, (Number(value) / max) * 100)}%`,
                          background: 'var(--yellow)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
              <div className="t-meta">
                Premi emessi {data.funnel.rewardIssued} · usati {data.funnel.rewardUsed}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h3>Ultimi 14 giorni</h3></div>
            <div className="panel-body">
              <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end', height: 120 }}>
                {data.series.map((s) => (
                  <div key={s.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }} title={`${s.date}: ${s.invites} inviti, ${s.validated} validati, ${s.bookings} prenotazioni`}>
                    <div style={{ height: `${(s.invites / maxSeries) * 40}px`, background: 'var(--ink)' }} />
                    <div style={{ height: `${(s.validated / maxSeries) * 40}px`, background: 'var(--cyan)' }} />
                    <div style={{ height: `${(s.bookings / maxSeries) * 40}px`, background: 'var(--yellow)' }} />
                  </div>
                ))}
              </div>
              <div className="t-meta" style={{ marginTop: 8 }}>
                ■ inviti · ■ validati · ■ prenotazioni
              </div>
            </div>
          </div>
        </div>

        <div className="panel" style={{ marginTop: 16 }}>
          <div className="panel-head"><h3>Eventi di funnel ({data.events.total})</h3></div>
          <div className="panel-body">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {Object.entries(data.events.byType)
                .sort((a, b) => b[1] - a[1])
                .map(([type, count]) => (
                  <span key={type} className="mode-tag">
                    {EVENT_LABEL[type] ?? type}: {count}
                  </span>
                ))}
            </div>
            <div className="t-meta" style={{ marginBottom: 10 }}>
              Email transazionali: {data.email.total} totali · {data.email.queued} in coda ·{' '}
              {data.email.sent} inviate · {data.email.suppressed} bloccate da opt-out.
            </div>
            <table className="table">
              <thead>
                <tr><th>Quando</th><th>Evento</th><th>Canale</th><th>Codice</th></tr>
              </thead>
              <tbody>
                {data.events.recent.map((e, i) => (
                  <tr key={`${e.type}-${e.at}-${i}`}>
                    <td className="mono">{fmtDate(e.at)}</td>
                    <td>{EVENT_LABEL[e.type] ?? e.type}</td>
                    <td>{e.channel ? CHANNEL_LABEL[e.channel] ?? e.channel : '—'}</td>
                    <td className="mono">{e.code ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.events.recent.length === 0 ? (
              <div className="empty">Nessun evento ancora: registra un utente con codice o attribuisci un invito.</div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
