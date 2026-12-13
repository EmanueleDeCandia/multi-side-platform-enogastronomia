'use client';

import { useState } from 'react';
import { api } from '@/lib/client';

/**
 * MF-03: banner post-voto. Chi non è attribuito può inserire il codice
 * dell'invito entro 14 giorni; la richiesta resta in attesa di conferma.
 */
export default function InlineClaim() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ referrerName?: string }>('/api/referral/claim', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setMsg(`Richiesta inviata a ${d.referrerName ?? 'chi ti ha invitato'}: attende la conferma.`);
      setCode('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (msg) return <div className="notice ok" style={{ marginTop: 8 }}>{msg}</div>;

  return (
    <div style={{ marginTop: 10 }}>
      <div className="t-meta" style={{ marginBottom: 6 }}>
        Sei stato invitato da un amico? Inserisci il suo codice entro 14 giorni.
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Codice invito"
          style={{ flex: 1, minWidth: 160 }}
        />
        <button className="btn small" onClick={submit} disabled={busy || code.trim().length < 4}>
          {busy ? 'Invio…' : 'Collega'}
        </button>
      </div>
      {error ? <div className="notice err" style={{ marginTop: 8 }}>{error}</div> : null}
    </div>
  );
}
