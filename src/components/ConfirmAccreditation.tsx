'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client';
import Link from 'next/link';

export default function ConfirmAccreditation({
  token,
  status,
  alreadyConfirmed,
}: {
  token: string;
  status: 'issued' | 'confirmed' | 'checked_in';
  alreadyConfirmed: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(alreadyConfirmed);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ ok: boolean; already: boolean }>('/api/accreditations/confirm', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setDone(true);
      setMsg(
        d.already
          ? 'Presenza già confermata: nessuna azione necessaria.'
          : 'Presenza confermata. Ti aspettiamo all’evento: mostra questo QR all’ingresso.',
      );
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done || status !== 'issued') {
    return (
      <div className="notice ok">
        {status === 'checked_in'
          ? 'Check-in effettuato: accredito utilizzato all’ingresso.'
          : 'Presenza confermata. Mostra il QR all’ingresso per il check-in.'}{' '}
        <Link href="/profilo" style={{ textDecoration: 'underline' }}>
          Vedi i tuoi accrediti
        </Link>
      </div>
    );
  }

  return (
    <div>
      <button className="btn primary" onClick={confirm} disabled={busy}>
        {busy ? 'Conferma in corso…' : 'Confermo la presenza'}
      </button>
      {msg ? <div className="notice ok" style={{ marginTop: 12 }}>{msg}</div> : null}
      {error ? (
        <div className="notice err" style={{ marginTop: 12 }}>
          {error}{' '}
          <Link href="/profilo" style={{ textDecoration: 'underline' }}>
            Vai al tuo profilo
          </Link>
        </div>
      ) : null}
      <p style={{ fontSize: 12, fontWeight: 700, marginTop: 10 }}>
        La conferma è nominale: la può dare solo il titolare dell’accredito, dal proprio account.
      </p>
    </div>
  );
}
