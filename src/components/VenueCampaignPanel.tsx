'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
import CampaignExperimentPanel, { type ExperimentSummary } from './CampaignExperimentPanel';

interface CampaignRow {
  id: string;
  code: string;
  name: string;
  kind: string;
  kind_label: string;
  state: 'active' | 'paused' | 'ended' | 'exhausted';
  invites: number;
  validated: number;
  bookings: number;
  revenue: number;
  rewardIssued: number;
  rewardCap: number;
  budgetEur: number;
  budgetUsed: number;
  budgetLeft: number;
  ends_at: string;
  experiment?: ExperimentSummary | null;
}

const KINDS: Array<{ value: string; label: string }> = [
  { value: 'show', label: 'Spettacolo' },
  { value: 'festival', label: 'Festival' },
  { value: 'ancillary_event', label: 'Evento ancillare' },
  { value: 'winery', label: 'Esperienza cantine' },
  { value: 'hotel_partner', label: 'Esperienza hotel partner' },
];

const STATE_LABEL: Record<string, string> = {
  active: 'Attiva',
  paused: 'In pausa',
  ended: 'Conclusa',
  exhausted: 'Esaurita',
};

export default function VenueCampaignPanel({ venueId }: { venueId: string }) {
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [kind, setKind] = useState('festival');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [budget, setBudget] = useState('600');
  const [cap, setCap] = useState('40');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!venueId) return;
    api<{ campaigns: CampaignRow[] }>(`/api/campaigns?venue_id=${venueId}`)
      .then((d) => setRows(d.campaigns))
      .catch(() => setRows([]));
  }, [venueId]);

  useEffect(load, [load]);

  const create = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const d = await api<{ campaign: { code: string; name: string } }>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          kind,
          code: code.trim() || undefined,
          venue_id: venueId,
          budget_eur: Number(budget),
          reward_cap: Number(cap),
        }),
      });
      setMsg(`Campagna creata: codice ${d.campaign.code}. Comunicalo al pubblico o stampalo sui materiali.`);
      setName('');
      setCode('');
      load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (row: CampaignRow) => {
    setErr('');
    try {
      await api(`/api/campaigns/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: row.state === 'paused' ? 'active' : 'paused' }),
      });
      load();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head"><h3>Campagne con codice dedicato</h3></div>
      <div className="panel-body">
        <p style={{ fontSize: 12, fontWeight: 700 }}>
          Spettacolo, festival, evento ancillare, esperienza cantine o hotel partner: ogni
          campagna ha un codice dedicato, un budget di sconti e un cap di premi. Gli inviti
          arrivati con il codice finiscono qui e nella dashboard marketing.
        </p>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="cmp-name">Nome campagna</label>
            <input id="cmp-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Festival del Verdicchio" />
          </div>
          <div className="field">
            <label htmlFor="cmp-kind">Tipologia</label>
            <select id="cmp-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cmp-code">Codice (opzionale)</label>
            <input id="cmp-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Generato se vuoto" />
          </div>
          <div className="field">
            <label htmlFor="cmp-budget">Budget sconti (€)</label>
            <input id="cmp-budget" type="number" min={1} value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cmp-cap">Cap premi (numero)</label>
            <input id="cmp-cap" type="number" min={1} value={cap} onChange={(e) => setCap(e.target.value)} />
          </div>
        </div>
        <button className="btn small primary" style={{ marginTop: 12 }} disabled={busy || name.trim().length < 3} onClick={create}>
          {busy ? 'Creo…' : 'Crea campagna'}
        </button>
        {msg ? <div className="notice ok" style={{ marginTop: 12 }}>{msg}</div> : null}
        {err ? <div className="notice err" style={{ marginTop: 12 }}>{err}</div> : null}

        {rows.length ? (
          <table className="table" style={{ marginTop: 16 }}>
            <thead>
              <tr><th>Campagna</th><th>Codice</th><th>Inviti</th><th>Premi</th><th>Budget</th><th>Stato</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <Fragment key={c.id}>
                <tr>
                  <td>
                    <b>{c.name}</b>
                    <div className="t-meta">{c.kind_label}</div>
                    {c.experiment ? (
                      <div className="t-meta" style={{ color: 'var(--ink)' }}>
                        A/B {c.experiment.status === 'ended' ? `concluso · ${c.experiment.winner ?? '—'}` : c.experiment.status === 'paused' ? 'in pausa' : 'in corso'} · confidenza {c.experiment.confidence}%
                      </div>
                    ) : null}
                  </td>
                  <td className="mono">{c.code}</td>
                  <td>{c.invites}</td>
                  <td>{c.rewardIssued} / {c.rewardCap}</td>
                  <td>€ {c.budgetUsed} / {c.budgetEur}</td>
                  <td>{STATE_LABEL[c.state] ?? c.state}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn small" onClick={() => toggle(c)}>
                        {c.state === 'paused' ? 'Riprendi' : 'Pausa'}
                      </button>
                      <button className="btn small" onClick={() => setOpenId(openId === c.id ? null : c.id)}>
                        {openId === c.id ? 'Chiudi A/B' : 'A/B'}
                      </button>
                    </div>
                  </td>
                </tr>
                {openId === c.id ? (
                  <tr>
                    <td colSpan={7} style={{ background: '#fff' }}>
                      <CampaignExperimentPanel campaignId={c.id} campaignName={c.name} onChanged={load} />
                    </td>
                  </tr>
                ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty" style={{ marginTop: 16 }}>Nessuna campagna per questa struttura.</div>
        )}
      </div>
    </div>
  );
}
