'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';

interface PinData {
  venue_id: string;
  date: string;
  pin: string | null;
  reason?: string;
}

export default function VenueStaffPanel({ venueId }: { venueId: string }) {
  const [pin, setPin] = useState<PinData | null>(null);
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadPin = useCallback(() => {
    setMsg('');
    api<PinData>(`/api/venues/${venueId}/pin`)
      .then((d) => setPin(d))
      .catch((e: Error) => {
        setPin(null);
        setErr(e.message);
      });
  }, [venueId]);

  useEffect(() => {
    setErr('');
    loadPin();
  }, [loadPin]);

  const submit = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const d = await api<{ edge: { id: string }; customer: { name: string } }>(
        `/api/venues/${venueId}/attribution`,
        {
          method: 'POST',
          body: JSON.stringify({
            referrer_code: code.trim(),
            customer: email.trim() || code.trim(),
            pin: pin?.pin ?? '',
          }),
        },
      );
      setMsg(
        `Invito attribuito a ${d.customer?.name ?? 'cliente'}: referral confermato e validabile con i prossimi voti.${
          note.trim() ? ` Nota staff: ${note.trim()}.` : ''
        }`,
      );
      setCode('');
      setEmail('');
      setNote('');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>Attribuzione in presenza (staff)</h3>
      </div>
      <div className="panel-body">
        <p style={{ fontSize: 12, fontWeight: 700 }}>
          PIN del giorno da dettare allo staff: vale per attribuire un invito fino a 180
          giorni indietro a chi è già iscritto. Nessun dato personale lasciato al tavolo.
        </p>
        {pin?.pin ? (
          <div className="notice ok" style={{ marginBottom: 12 }}>
            PIN di oggi ({pin.date}): <b className="mono" style={{ fontSize: 22, letterSpacing: 3 }}>{pin.pin}</b>
            <button className="btn small" style={{ marginLeft: 10 }} onClick={loadPin}>Rigenera vista</button>
          </div>
        ) : (
          <div className="notice info" style={{ marginBottom: 12 }}>
            PIN non disponibile per questo utente/struttura{pin?.reason ? ` (${pin.reason})` : ''}.
            Solo owner e admin possono generarlo.
          </div>
        )}

        <div className="form-grid">
          <div className="field">
            <label htmlFor="att-code">Codice invito del cliente (8 caratteri)</label>
            <input id="att-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD2345" />
          </div>
          <div className="field">
            <label htmlFor="att-email">oppure email del cliente</label>
            <input id="att-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="cliente@esempio.it" />
          </div>
        </div>
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="att-note">Nota per lo staff (facoltativa)</label>
          <input id="att-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tavolo 4, cena del 12/12" />
        </div>
        <div className="field" style={{ marginTop: 8 }}>
          <label htmlFor="att-pin">PIN del giorno</label>
          <input id="att-pin" value={pin?.pin ?? ''} readOnly placeholder="—" />
        </div>
        <button
          className="btn small primary"
          style={{ marginTop: 12 }}
          disabled={busy || (!code.trim() && !email.trim()) || !pin?.pin}
          onClick={submit}
        >
          {busy ? 'Attribuisco…' : 'Attribuisci invito'}
        </button>
        {msg ? <div className="notice ok" style={{ marginTop: 12 }}>{msg}</div> : null}
        {err ? <div className="notice err" style={{ marginTop: 12 }}>{err}</div> : null}
      </div>
    </div>
  );
}
