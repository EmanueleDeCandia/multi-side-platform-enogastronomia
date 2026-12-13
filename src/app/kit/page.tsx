'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client';
import QrCode from '@/components/QrCode';

interface KitData {
  user: { name: string; referral_code: string; status_tier: string | null };
  referralCode: string;
  referralLink: string;
  inviteLink: string;
  stats: { directValidated: number; totalValidated: number };
}

const MESSAGES = [
  'Sto votando le ricette delle Marche su Marche in Tavola: entra dal mio link e votiamo insieme.',
  'Ti va un weekend enogastronomico? Con il mio invito sblocchi il concorso e i premi delle Marche.',
  'Ci vediamo al tavolo: scansione il QR e vota il piatto. Se ti iscrivi, usa il mio codice.',
];

export default function KitPage() {
  const [data, setData] = useState<KitData | null>(null);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState('');
  const [messageIdx, setMessageIdx] = useState(0);

  useEffect(() => {
    api<KitData>('/api/referral/me')
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteUrl = data ? `${origin}${data.inviteLink}` : '';
  const messages = useMemo(
    () => MESSAGES.map((m) => `${m}\n${inviteUrl}`),
    [inviteUrl],
  );

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(''), 1800);
    } catch {
      setCopied('Copia non disponibile: seleziona il testo a mano');
    }
  };

  if (error) {
    return (
      <section className="section">
        <div className="wrap">
          <div className="notice err">{error}</div>
          <Link className="btn primary" href="/iscriviti">
            Registrati per avere il kit
          </Link>
        </div>
      </section>
    );
  }
  if (!data) return <section className="section"><div className="wrap">Preparo il tuo kit…</div></section>;

  return (
    <>
      <section className="section kit-page">
        <div className="wrap">
          <div className="section-head no-print">
            <span className="tag">Kit ambassador · da usare anche di persona</span>
            <h2>Il tuo kit invito</h2>
            <p>
              Codice parlato, QR da mostrare al tavolo, card stampabile e messaggi pronti. Il
              kit funziona senza app: chi lo riceve apre il link e si iscrive.
            </p>
          </div>

          <div className="two-col no-print">
            <div className="panel">
              <div className="panel-head"><h3>Codice e QR personale</h3></div>
              <div className="panel-body" style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 34, fontWeight: 900, letterSpacing: 4, marginBottom: 8 }}>
                  {data.referralCode}
                </div>
                <QrCode value={data.inviteLink} size={150} label="Mostra e fai scansionare" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                  <button className="btn small primary" onClick={() => setFullscreen(true)}>
                    Schermo intero
                  </button>
                  <button className="btn small" onClick={() => copy(data.referralCode, 'Codice copiato')}>
                    Copia codice
                  </button>
                  <button className="btn small" onClick={() => copy(inviteUrl, 'Link copiato')}>
                    Copia link
                  </button>
                </div>
                {copied ? <div className="notice ok" style={{ marginTop: 10 }}>{copied}</div> : null}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Messaggi pronti</h3></div>
              <div className="panel-body">
                <div className="field" style={{ marginBottom: 10 }}>
                  <label htmlFor="msg">Messaggio {messageIdx + 1} di {messages.length}</label>
                  <textarea
                    id="msg"
                    readOnly
                    rows={4}
                    value={messages[messageIdx]}
                    style={{ width: '100%' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn small" onClick={() => setMessageIdx((i) => (i + 1) % messages.length)}>
                    Cambia messaggio
                  </button>
                  <button className="btn small primary" onClick={() => copy(messages[messageIdx], 'Messaggio copiato')}>
                    Copia messaggio
                  </button>
                  <a
                    className="btn small"
                    href={`https://wa.me/?text=${encodeURIComponent(messages[messageIdx])}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp
                  </a>
                  <a
                    className="btn small"
                    href={`https://t.me/share/url?url=${encodeURIComponent(inviteUrl)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Telegram
                  </a>
                </div>
                <p style={{ fontSize: 12, fontWeight: 700, marginTop: 10 }}>
                  Al tavolo: mostra il QR o detta il codice a 8 caratteri. L’invito si valida
                  quando il tuo amico vota; per chi ha già un account c’è il claim dal profilo.
                </p>
              </div>
            </div>
          </div>

          <div className="panel print-only-card" style={{ marginTop: 16 }}>
            <div className="panel-body kit-print-card">
              <div>
                <div className="kit-kicker">Marche in Tavola · invito personale</div>
                <div className="kit-name">{data.user.name}</div>
                <div className="kit-code">{data.referralCode}</div>
                <div className="kit-note">
                  Inquadra il QR o inserisci il codice su marcheintavola.it/iscriviti.
                  Vota una ricetta: il mio invito si valida con il tuo voto.
                </div>
              </div>
              <QrCode value={data.inviteLink} size={120} label="Scansiona" />
            </div>
          </div>

          <div className="no-print" style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary" onClick={() => window.print()}>
              Stampa la card
            </button>
            <Link className="btn" href="/referral">Torna al tuo referral</Link>
          </div>
        </div>
      </section>

      {fullscreen ? (
        <div className="kit-fullscreen" role="dialog" aria-label="QR a schermo intero">
          <div style={{ textAlign: 'center' }}>
            <div className="kit-kicker">Il mio codice invito</div>
            <div style={{ fontSize: 52, fontWeight: 900, letterSpacing: 6 }}>{data.referralCode}</div>
            <div style={{ background: '#fff', padding: 16, display: 'inline-block', marginTop: 12 }}>
              <QrCode value={data.inviteLink} size={240} label="Scansiona e iscriviti" />
            </div>
            <div style={{ marginTop: 16 }}>
              <button className="btn primary" onClick={() => setFullscreen(false)}>
                Chiudi
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
