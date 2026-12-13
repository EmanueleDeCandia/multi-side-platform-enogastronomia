'use client';

import { useState } from 'react';
import { api } from '@/lib/client';

export default function RedeemButton({ token, venueId }: { token: string; venueId: string | null }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [ok, setOk] = useState<boolean | null>(null);

  const redeem = async () => {
    setBusy(true);
    setMsg('');
    try {
      await api('/api/vouchers/redeem', {
        method: 'POST',
        body: JSON.stringify({ qr_token: token, venue_id: venueId ?? undefined }),
      });
      setOk(true);
      setMsg('Voucher riscattato. Il QR è ora invalidato: il doppio uso è bloccato dal dominio.');
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button className="btn primary" onClick={redeem} disabled={busy}>
        {busy ? 'Verifica in corso…' : 'Riscatta questo voucher'}
      </button>
      {msg ? <div className={`notice ${ok ? 'ok' : 'err'}`} style={{ marginTop: 12 }}>{msg}</div> : null}
    </div>
  );
}
