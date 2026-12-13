'use client';

import { useState } from 'react';
import { api } from '@/lib/client';

/**
 * MF-03: chi ha già un account e sta votando dal tavolo può dichiarare chi lo
 * ha invitato. L'attribuzione è verificata col QR del tavolo e resta in attesa
 * se l'invitato non ha ancora votato (qui il voto è contestuale).
 */
export default function TableAttribution({ tableToken }: { tableToken: string }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ referrerName?: string }>('/api/referral/onsite', {
        method: 'POST',
        body: JSON.stringify({ code, table_token: tableToken }),
      });
      setMsg(`Invito collegato a ${d.referrerName ?? 'chi ti ha invitato'}: si validerà col tuo voto.`);
      setCode('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head"><h3>Chi ti ha invitato?</h3></div>
      <div className="panel-body">
        <p style={{ fontWeight: 700, marginBottom: 8 }}>
          Sei qui grazie a un amico ambassador? Inserisci il suo codice: il referral resta
          collegato al tavolo e vale al tuo primo voto.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Codice invito (es. 7K2M9QRT)"
            style={{ flex: 1, minWidth: 200 }}
          />
          <button className="btn small primary" onClick={submit} disabled={busy || code.trim().length < 4}>
            {busy ? 'Invio…' : 'Collega invito'}
          </button>
        </div>
        {msg ? <div className="notice ok" style={{ marginTop: 10 }}>{msg}</div> : null}
        {error ? <div className="notice err" style={{ marginTop: 10 }}>{error}</div> : null}
      </div>
    </div>
  );
}
