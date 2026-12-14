'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';

// ── MF-12: pannello dell'esperimento A/B di una campagna ─────────────────────

interface VariantResult {
  variant: 'A' | 'B';
  label: string;
  headline: string;
  welcome_pct: number;
  exposures: number;
  invites: number;
  validated: number;
  bookings: number;
  revenue: number;
  rewards_issued: number;
  rewards_redeemed: number;
  converted: number;
  total: number;
  rate_pct: number;
  revenue_per_invite: number;
}

export interface ExperimentSummary {
  id: string;
  campaign_id: string;
  campaign_code: string;
  status: 'running' | 'paused' | 'ended';
  split_b_pct: number;
  primary_metric: 'conversion_rate' | 'revenue' | 'reward_redemption';
  primary_metric_label: string;
  sample_goal: number;
  started_at: string;
  updated_at: string;
  ended_at: string | null;
  winner: 'A' | 'B' | null;
  variants: { A: VariantResult; B: VariantResult };
  exposures: number;
  leader: 'A' | 'B' | null;
  lift_pct: number | null;
  confidence: number;
  samples_ready: boolean;
  recommendation: string;
}

const STATUS_LABEL: Record<string, string> = {
  running: 'In corso',
  paused: 'In pausa',
  ended: 'Concluso',
};

const METRICS: Array<{ value: ExperimentSummary['primary_metric']; label: string }> = [
  { value: 'conversion_rate', label: 'Tasso di validazione degli inviti' },
  { value: 'revenue', label: 'Fatturato per invito' },
  { value: 'reward_redemption', label: 'Riscatto dei premi' },
];

const fmt = (value: number) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 }).format(value);

export default function CampaignExperimentPanel({
  campaignId,
  campaignName,
  onChanged,
}: {
  campaignId: string;
  campaignName?: string;
  onChanged?: () => void;
}) {
  const [experiment, setExperiment] = useState<ExperimentSummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [split, setSplit] = useState('50');
  const [goal, setGoal] = useState('30');
  const [metric, setMetric] = useState<ExperimentSummary['primary_metric']>('conversion_rate');
  const [headlineA, setHeadlineA] = useState('Entra nel concorso, vota le ricette delle Marche e sblocca il premio di benvenuto.');
  const [headlineB, setHeadlineB] = useState('Il tuo invito vale subito: vota una ricetta e ricevi il premio di benvenuto maggiorato al 15%.');
  const [welcomeA, setWelcomeA] = useState('10');
  const [welcomeB, setWelcomeB] = useState('15');
  const [newSplit, setNewSplit] = useState('');

  const load = useCallback(() => {
    if (!campaignId) return;
    setLoaded(false);
    api<{ experiment: ExperimentSummary | null }>(`/api/campaigns/${campaignId}/experiment`)
      .then((d) => {
        setExperiment(d.experiment);
        if (d.experiment) setNewSplit(String(d.experiment.split_b_pct));
      })
      .catch(() => setExperiment(null))
      .finally(() => setLoaded(true));
  }, [campaignId]);

  useEffect(load, [load]);

  const start = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const d = await api<{ experiment: ExperimentSummary }>(`/api/campaigns/${campaignId}/experiment`, {
        method: 'POST',
        body: JSON.stringify({
          split_b_pct: Number(split),
          sample_goal: Number(goal),
          primary_metric: metric,
          headline_a: headlineA.trim(),
          headline_b: headlineB.trim(),
          welcome_pct_a: Number(welcomeA),
          welcome_pct_b: Number(welcomeB),
        }),
      });
      setExperiment(d.experiment);
      setMsg('Esperimento avviato: l’assegnazione delle varianti è attiva sulla landing della campagna.');
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setErr = (value: string) => setError(value);

  const patch = async (body: Record<string, unknown>, okMessage: string) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const d = await api<{ experiment: ExperimentSummary }>(`/api/campaigns/${campaignId}/experiment`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      setExperiment(d.experiment);
      setMsg(okMessage);
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const card = (variant: 'A' | 'B') => {
    if (!experiment) return null;
    const row = experiment.variants[variant];
    const isLeader = experiment.leader === variant;
    return (
      <div
        key={variant}
        style={{
          border: '2px solid var(--ink)',
          padding: 12,
          background: experiment.winner === variant ? 'var(--yellow)' : 'var(--paper-2)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <b>
            {variant} · {row.label}
          </b>
          {experiment.winner === variant ? <span className="mono">vincitrice</span> : isLeader ? <span className="mono">in vantaggio</span> : null}
        </div>
        <div className="t-meta" style={{ marginBottom: 8 }}>{row.headline}</div>
        <div className="t-meta">Premio di benvenuto: <b>-{row.welcome_pct}%</b></div>
        <table className="table" style={{ marginTop: 8 }}>
          <tbody>
            <tr><td>Esposizioni</td><td><b>{fmt(row.exposures)}</b></td></tr>
            <tr><td>Inviti</td><td><b>{fmt(row.invites)}</b></td></tr>
            <tr><td>Validati</td><td><b>{fmt(row.validated)}</b></td></tr>
            <tr><td>Prenotazioni</td><td><b>{fmt(row.bookings)}</b></td></tr>
            <tr><td>Fatturato</td><td><b>€ {fmt(row.revenue)}</b></td></tr>
            <tr><td>Premi emessi / usati</td><td><b>{fmt(row.rewards_issued)} / {fmt(row.rewards_redeemed)}</b></td></tr>
            <tr>
              <td>{experiment.primary_metric_label}</td>
              <td><b>{row.rate_pct}%</b></td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  };

  if (!loaded) {
    return <div className="empty">Carico l’esperimento A/B…</div>;
  }

  return (
    <div>
      <p style={{ fontSize: 12, fontWeight: 700 }}>
        A/B sulla campagna{campaignName ? ` «${campaignName}»` : ''}: la variante cambia la copy
        dell’invito e il valore del premio di benvenuto. L’assegnazione è stabile per device, quindi
        nessun invitato passa da una variante all’altra.
      </p>

      {error ? <div className="notice err">{error}</div> : null}
      {msg ? <div className="notice ok">{msg}</div> : null}

      {!experiment ? (
        <>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="exp-split">Traffico alla variante B (%)</label>
              <input id="exp-split" type="number" min={5} max={95} step={5} value={split} onChange={(e) => setSplit(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-goal">Inviti per variante prima del verdetto</label>
              <input id="exp-goal" type="number" min={10} value={goal} onChange={(e) => setGoal(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-metric">Metrica primaria</label>
              <select id="exp-metric" value={metric} onChange={(e) => setMetric(e.target.value as ExperimentSummary['primary_metric'])}>
                {METRICS.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="exp-wa">Premio variante A (%)</label>
              <input id="exp-wa" type="number" min={5} max={30} value={welcomeA} onChange={(e) => setWelcomeA(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="exp-wb">Premio variante B (%)</label>
              <input id="exp-wb" type="number" min={5} max={30} value={welcomeB} onChange={(e) => setWelcomeB(e.target.value)} />
            </div>
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="exp-ha">Testo variante A (controllo)</label>
            <textarea id="exp-ha" rows={2} value={headlineA} onChange={(e) => setHeadlineA(e.target.value)} />
          </div>
          <div className="field" style={{ marginTop: 10 }}>
            <label htmlFor="exp-hb">Testo variante B (test)</label>
            <textarea id="exp-hb" rows={2} value={headlineB} onChange={(e) => setHeadlineB(e.target.value)} />
          </div>
          <button className="btn small primary" style={{ marginTop: 12 }} disabled={busy} onClick={start}>
            {busy ? 'Avvio…' : 'Avvia esperimento A/B'}
          </button>
        </>
      ) : (
        <>
          <div
            className="badge-grid"
            style={{ marginBottom: 12, alignItems: 'center' }}
          >
            <span className="badge-chip">{STATUS_LABEL[experiment.status] ?? experiment.status}</span>
            <span className="badge-chip">Split {experiment.split_b_pct}% su B</span>
            <span className="badge-chip">{experiment.primary_metric_label}</span>
            <span className="badge-chip">
              Campione {experiment.variants.A.total}/{experiment.sample_goal} A ·{' '}
              {experiment.variants.B.total}/{experiment.sample_goal} B
            </span>
            <span className="badge-chip">Confidenza {experiment.confidence}%</span>
            {experiment.lift_pct !== null ? <span className="badge-chip">Lift B {experiment.lift_pct}%</span> : null}
          </div>

          <div className="two-col" style={{ marginBottom: 12 }}>
            {card('A')}
            {card('B')}
          </div>

          <div className="notice info" style={{ fontSize: 13 }}>{experiment.recommendation}</div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {experiment.status === 'running' ? (
              <button className="btn small" disabled={busy} onClick={() => patch({ status: 'paused' }, 'Esperimento in pausa: le esposizioni sono sospese.')}>
                Metti in pausa
              </button>
            ) : null}
            {experiment.status === 'paused' ? (
              <button className="btn small primary" disabled={busy} onClick={() => patch({ status: 'running' }, 'Esperimento ripreso.')}>
                Riprendi
              </button>
            ) : null}
            {experiment.status !== 'ended' ? (
              <>
                <div className="field" style={{ maxWidth: 180 }}>
                  <label htmlFor="exp-new-split">Nuovo split B (%)</label>
                  <input id="exp-new-split" type="number" min={5} max={95} step={5} value={newSplit} onChange={(e) => setNewSplit(e.target.value)} />
                </div>
                <button
                  className="btn small"
                  disabled={busy}
                  onClick={() => patch({ split_b_pct: Number(newSplit) }, `Split aggiornato al ${newSplit}% su B.`)}
                >
                  Aggiorna split
                </button>
                <button
                  className="btn small"
                  disabled={busy}
                  onClick={() => patch({ status: 'ended' }, 'Esperimento concluso con il vincitore suggerito dai dati.')}
                >
                  Concludi e dichiara il vincitore
                </button>
                <button className="btn small" disabled={busy} onClick={() => patch({ status: 'ended', winner: 'A' }, 'Concluso: vince la variante A.')}>
                  Concludi: vince A
                </button>
                <button className="btn small" disabled={busy} onClick={() => patch({ status: 'ended', winner: 'B' }, 'Concluso: vince la variante B.')}>
                  Concludi: vince B
                </button>
              </>
            ) : (
              <span className="t-meta">
                Concluso il {new Date(experiment.ended_at ?? experiment.updated_at).toLocaleString('it-IT')} · vincitore:{' '}
                <b>{experiment.winner ?? 'nessuno dichiarato'}</b>
              </span>
            )}
          </div>

          {experiment.status === 'ended' ? (
            <button
              className="btn small primary"
              style={{ marginTop: 12 }}
              disabled={busy}
              onClick={() => {
                setExperiment(null);
                setErr('');
                setMsg('Pronto per un nuovo esperimento sulla stessa campagna.');
              }}
            >
              Avvia un nuovo esperimento
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
