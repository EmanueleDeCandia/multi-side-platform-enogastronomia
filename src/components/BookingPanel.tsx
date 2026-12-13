'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client';

const PROVENANCE = ['Residente nelle Marche', 'Turista in visita', 'Turista in programma'];
const SPEND = ['Meno di 30 €', '30–60 €', '60–120 €', 'Oltre 120 €'];

const TYPE_LABEL: Record<string, string> = {
  visitor: 'Ingresso prenotato',
  showcooking: 'Showcooking con gli chef',
  vip_guest: 'Ospite VIP',
  popular_jury: 'Giuria popolare qualificata',
};

export default function BookingPanel({
  experienceId,
  title,
  priceEur,
  prizeDiscount,
}: {
  experienceId: string;
  title: string;
  priceEur?: number;
  prizeDiscount?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [provenance, setProvenance] = useState('');
  const [spend, setSpend] = useState('');
  const [surveySent, setSurveySent] = useState(false);
  const [payment, setPayment] = useState<'onsite' | 'online'>('onsite');
  const [accreditation, setAccreditation] = useState<{
    id: string;
    qr_token: string;
    type: string;
    amount_eur: number;
    discount_eur: number;
    payment_status: 'due' | 'paid';
    payment_method: 'onsite' | 'online';
  } | null>(null);

  const base = priceEur ?? 0;
  const discount = prizeDiscount ? Math.round(base * 0.2 * 100) / 100 : 0;
  const amount = Math.round((base - discount) * 100) / 100;

  const book = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{
        accreditation: {
          id: string;
          qr_token: string;
          type: string;
          amount_eur: number;
          discount_eur: number;
          payment_status: 'due' | 'paid';
          payment_method: 'onsite' | 'online';
        };
      }>(`/api/experiences/${experienceId}/book`, {
        method: 'POST',
        body: JSON.stringify({ payment }),
      });
      setAccreditation(d.accreditation);
      setMsg(
        `Prenotazione registrata per: ${title}. QR di presenza emesso${
          d.accreditation.payment_status === 'due'
            ? `: € ${d.accreditation.amount_eur} da saldare alla presenza`
            : arricchisciPagamento(d.accreditation.amount_eur)
        }.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const arricchisciPagamento = (value: number) => ` pagato online (€ ${value})`;

  return (
    <div>
      <div className="pay-choice">
        <label>
          <input
            type="radio"
            name={`pay-${experienceId}`}
            checked={payment === 'onsite'}
            onChange={() => setPayment('onsite')}
          />
          Pago alla presenza
        </label>
        <label>
          <input
            type="radio"
            name={`pay-${experienceId}`}
            checked={payment === 'online'}
            onChange={() => setPayment('online')}
          />
          Pago online ora
        </label>
      </div>
      {base > 0 ? (
        <div className="t-meta" style={{ marginBottom: 6 }}>
          € {base} {discount > 0 ? `− sconto premio 20% (€ ${discount}) = € ${amount}` : 'a persona'}
        </div>
      ) : null}
      <button className="btn blue small" onClick={book} disabled={busy}>
        {busy ? 'Prenotazione…' : 'Prenota esperienza'}
      </button>
      {msg ? <div className="notice ok" style={{ marginTop: 10 }}>{msg}</div> : null}
      {accreditation ? (
        <div className="accreditation-card" style={{ marginTop: 10 }}>
          <div>
            <span className="challenge-tag">QR di presenza</span>
            <div style={{ fontWeight: 900, marginTop: 6 }}>{TYPE_LABEL[accreditation.type]}</div>
            <div className="t-meta">
              {accreditation.payment_status === 'due'
                ? `€ ${accreditation.amount_eur} da saldare alla presenza`
                : `Pagato € ${accreditation.amount_eur}`}{' '}
              · il QR apre conferma e pagamento
            </div>
          </div>
          <Link className="btn small primary" href={`/accredito/${encodeURIComponent(accreditation.qr_token)}`}>
            Apri il QR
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
