'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

const PROVENANCE = ['Residente nelle Marche', 'Turista in visita', 'Turista in programma'];
const SPEND = ['Meno di 30 €', '30–60 €', '60–120 €', 'Oltre 120 €'];

export default function BookingPanel({ experienceId, title }: { experienceId: string; title: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [provenance, setProvenance] = useState('');
  const [spend, setSpend] = useState('');
  const [surveySent, setSurveySent] = useState(false);
  const [accreditation, setAccreditation] = useState<{ id: string; qr_token: string; type: string } | null>(null);

  const book = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{
        accreditation: { id: string; qr_token: string; type: string } | null;
        eligibility: string | null;
      }>(`/api/experiences/${experienceId}/book`, { method: 'POST', body: JSON.stringify({}) });
      setAccreditation(d.accreditation);
      setMsg(
        d.accreditation
          ? `Prenotazione registrata per: ${title}. Accredito evento emesso.`
          : `Prenotazione registrata per: ${title}.`,
      );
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
      {accreditation ? (
        <div className="accreditation-card" style={{ marginTop: 10 }}>
          <div>
            <span className="challenge-tag">Accredito evento</span>
            <div style={{ fontWeight: 900, marginTop: 6 }}>
              {accreditation.type === 'showcooking'
                ? 'Showcooking con gli chef'
                : accreditation.type === 'vip_guest'
                  ? 'Ospite VIP'
                  : 'Giuria popolare qualificata'}
            </div>
            <div className="t-meta">Il QR apre il link di conferma della presenza</div>
          </div>
          <Link className="btn small primary" href={`/accredito/${encodeURIComponent(accreditation.qr_token)}`}>
            Apri e conferma
          </Link>
        </div>
      ) : null}
      {error ? <div className="notice err" style={{ marginTop: 10 }}>{error}</div> : null}

      {msg ? (
        <div style={{ marginTop: 12, border: '2px solid var(--ink)', padding: 12, background: '#fff' }}>
          <div style={{ fontSize: 11, fontWeight: 900, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
            Micro-survey post-prenotazione (2 clic)
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={`prov-${experienceId}`}>Da dove vieni?</label>
              <select id={`prov-${experienceId}`} value={provenance} onChange={(e) => setProvenance(e.target.value)}>
                <option value="">Seleziona…</option>
                {PROVENANCE.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`spend-${experienceId}`}>Spesa prevista in loco</label>
              <select id={`spend-${experienceId}`} value={spend} onChange={(e) => setSpend(e.target.value)}>
                <option value="">Seleziona…</option>
                {SPEND.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <button
            className="btn small primary"
            style={{ marginTop: 10 }}
            disabled={!provenance || !spend || surveySent}
            onClick={async () => {
              try {
                await api('/api/lab/survey', {
                  method: 'POST',
                  body: JSON.stringify({
                    context: 'post_booking',
                    question: `Esperienza «${title}» — provenienza e spesa`,
                    answer: `${provenance} · ${spend}`,
                  }),
                });
              } finally {
                setSurveySent(true);
              }
            }}
          >
            {surveySent ? 'Grazie, dati inviati alla struttura' : 'Invia risposta'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
