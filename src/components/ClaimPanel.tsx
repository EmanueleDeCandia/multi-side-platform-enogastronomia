'use client';

import { useState } from 'react';
import { api } from '@/lib/client';

export interface ClaimRow {
  edge_id: string;
  referred_name: string;
  status: 'pending' | 'validated';
  confirmed: boolean;
  has_activity: boolean;
  created_at: string;
}

/**
 * MF-02: claim post-iscrizione ("chi ti ha invitato?") e conferma dei claim
 * ricevuti. La finestra è di 14 giorni dall'iscrizione, un solo claim per utente.
 */
export default function ClaimPanel({
  hasReferrer,
  claims,
  onChanged,
}: {
  hasReferrer: boolean;
  claims: ClaimRow[];
  onChanged?: () => void;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState<string[]>([]);

  const submit = async () => {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const d = await api<{ referrerName?: string }>('/api/referral/claim', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setMsg(
        `Claim inviato: ${d.referrerName ?? 'il tuo referrer'} deve confermare l'invito dal suo account.`,
      );
      setCode('');
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (edgeId: string) => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ validated: boolean }>(`/api/referral/claims/${edgeId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setConfirmed((prev) => [...prev, edgeId]);
      setMsg(d.validated ? 'Claim confermato e già validato: conta per i premi.' : 'Claim confermato: si validerà al primo voto dell’invitato.');
      onChanged?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {!hasReferrer ? (
        <div style={{ marginBottom: 14 }}>
          <p style={{ fontWeight: 700, marginBottom: 8 }}>
            Sei stato invitato da qualcuno ma non hai inserito il codice? Puoi collegarlo
            entro 14 giorni dall’iscrizione: il referrer dovrà confermare.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Codice invito (es. 7K2M9QRT)"
              style={{ flex: 1, minWidth: 200 }}
            />
            <button className="btn small primary" onClick={submit} disabled={busy || code.trim().length < 4}>
              {busy ? 'Invio…' : 'Collega il mio invito'}
            </button>
          </div>
        </div>
      ) : null}

      {claims.length > 0 ? (
        <div>
          <div className="t-meta" style={{ marginBottom: 6 }}>
            <b>Inviti da confermare</b> — claim ricevuti in presenza o dopo l’iscrizione
          </div>
          {claims.map((c) => {
            const done = c.confirmed || confirmed.includes(c.edge_id);
            return (
              <div className="challenge-row" key={c.edge_id}>
                <div style={{ flex: 1, minWidth: 170 }}>
                  <b>{c.referred_name}</b>
                  <div className="t-meta">
                    claim del {new Date(c.created_at).toLocaleDateString('it-IT')}
                    {c.has_activity ? ' · ha già votato' : ' · nessuna attività'}
                  </div>
                </div>
                <span className={`status-pill ${done ? 'ok' : 'pending'}`}>
                  {done ? 'confermato' : 'da confermare'}
                </span>
                {!done ? (
                  <button className="btn small primary" onClick={() => confirm(c.edge_id)} disabled={busy}>
                    Conferma invito
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {msg ? <div className="notice ok" style={{ marginTop: 10 }}>{msg}</div> : null}
      {error ? <div className="notice err" style={{ marginTop: 10 }}>{error}</div> : null}
    </div>
  );
}
