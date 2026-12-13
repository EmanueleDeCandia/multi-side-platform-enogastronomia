'use client';

import { useState } from 'react';
import { api } from '@/lib/client';

export default function BookingPanel({ experienceId, title }: { experienceId: string; title: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const book = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/experiences/${experienceId}/book`, { method: 'POST', body: JSON.stringify({}) });
      setMsg(`Prenotazione registrata per: ${title}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button className="btn blue small" onClick={book} disabled={busy}>
        {busy ? 'Prenotazione…' : 'Prenota esperienza'}
      </button>
      {msg ? <div className="notice ok" style={{ marginTop: 10 }}>{msg}</div> : null}
      {error ? <div className="notice err" style={{ marginTop: 10 }}>{error}</div> : null}
    </div>
  );
}
