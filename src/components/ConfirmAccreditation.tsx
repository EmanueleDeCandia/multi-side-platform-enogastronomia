'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client';
import Link from 'next/link';

export default function ConfirmAccreditation({
  token,
  status,
  alreadyConfirmed,
  paymentStatus,
  amount,
  paymentMethod,
}: {
  token: string;
  status: 'issued' | 'confirmed' | 'checked_in';
  alreadyConfirmed: boolean;
  paymentStatus: 'due' | 'paid';
  amount: number;
  paymentMethod: 'onsite' | 'online';
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(alreadyConfirmed);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [paid, setPaid] = useState(paymentStatus === 'paid');
  const [payMsg, setPayMsg] = useState('');

  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ already: boolean }>('/api/accreditations/pay', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setPaid(true);
      setPayMsg(
        d.already
          ? 'Pagamento già registrato.'
          : `Pagamento di € ${amount} registrato sul tuo account.`,
      );
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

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

  const paymentBlock = paid ? (
    <div className="notice ok">
      Pagamento registrato (€ {amount}).
      {paymentMethod === 'onsite' ? ' Saldato alla presenza dal QR.' : ' Pagato online in prenotazione.'}
    </div>
  ) : (
    <div className="panel" style={{ marginBottom: 14 }}>
      <div className="panel-head"><h3>Pagamento in sospeso</h3></div>
      <div className="panel-body">
        <p style={{ fontWeight: 700 }}>
          L&apos;importo di € {amount} non è ancora stato pagato: nella prenotazione non tutti gli
          utenti pagano online. Questo QR ti riporta al tuo account e ti permette di saldare
          <b> al momento della presenza</b>.
        </p>
        <button className="btn primary" onClick={pay} disabled={busy}>
          {busy ? 'Pagamento…' : `Paga € ${amount} ora`}
        </button>
        {payMsg ? <div className="notice ok" style={{ marginTop: 10 }}>{payMsg}</div> : null}
      </div>
    </div>
  );

  if (done || status !== 'issued') {
    return (
      <div>
        {paymentBlock}
        <div className="notice ok">
          {status === 'checked_in'
            ? 'Check-in effettuato: accredito utilizzato all’ingresso.'
            : 'Presenza confermata. Mostra il QR all’ingresso per il check-in.'}{' '}
          <Link href="/profilo" style={{ textDecoration: 'underline' }}>
            Vedi i tuoi accrediti
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      {paymentBlock}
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
