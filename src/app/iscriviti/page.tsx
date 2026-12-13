'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, setCurrentUserId } from '@/lib/client';

function RegisterForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [ref, setRef] = useState(params.get('ref') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [warning, setWarning] = useState('');
  const [codeState, setCodeState] = useState<{
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    referrerName?: string;
    message?: string;
    campaign?: { name: string; kindLabel: string; acceptsInvites: boolean } | null;
  }>({ status: 'idle' });
  const viaLink = Boolean(params.get('ref'));

  useEffect(() => {
    const r = params.get('ref');
    if (r) setRef(r);
  }, [params]);

  // MF-01: verifica del codice mentre si digita, con conferma “Invitato da …”.
  useEffect(() => {
    const value = ref.trim();
    if (value.length < 4) {
      setCodeState({ status: 'idle' });
      return;
    }
    setCodeState({ status: 'checking' });
    const timer = setTimeout(() => {
      api<{
        valid: boolean;
        referrerName?: string;
        reason?: string;
        campaign?: { name: string; kindLabel: string; acceptsInvites: boolean } | null;
      }>(`/api/referral/code/${encodeURIComponent(value)}`)
        .then((d) =>
          d.valid
            ? setCodeState({ status: 'valid', referrerName: d.referrerName, campaign: d.campaign ?? null })
            : setCodeState({ status: 'invalid', message: d.reason ?? 'codice non riconosciuto' }),
        )
        .catch((e: Error) => setCodeState({ status: 'invalid', message: e.message }));
    }, 450);
    return () => clearTimeout(timer);
  }, [ref]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{
        user: { id: string; referral_code: string };
        edge: unknown;
        referralIssue: 'not_found' | 'self' | 'already' | null;
        referrerName: string | null;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          referral_code: ref.trim() || undefined,
          via: viaLink ? 'link' : 'manual',
        }),
      });
      setCurrentUserId(d.user.id);
      setDone(
        `Registrazione completata. Il tuo codice referral è ${d.user.referral_code}. ${
          d.edge ? 'Invito collegato: vota per validarlo.' : ''
        }`,
      );
      if (d.referralIssue) {
        setWarning(
          d.referralIssue === 'not_found'
            ? 'Il codice inserito non è stato riconosciuto: l’iscrizione è attiva, ma il referral non è collegato. Puoi riprovare dal profilo entro 14 giorni.'
            : d.referralIssue === 'self'
              ? 'Non puoi usare il tuo stesso codice: il referral non è stato collegato.'
              : 'Questo invito non può essere collegato.',
        );
      }
      setTimeout(() => router.push('/profilo'), warning ? 4000 : 1600);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 640 }}>
        <div className="section-head">
          <span className="tag">Ingresso community</span>
          <h2>Registrati e vota</h2>
        </div>
        <div className="panel">
          <div className="panel-body">
            <div className="form-grid">
              <div className="field">
                <label htmlFor="name">Nome e cognome</label>
                <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Maria Rossi" />
              </div>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="maria@example.it" />
              </div>
              <div className="field full">
                <label htmlFor="ref">Codice referral (opzionale — se un amico ti ha invitato)</label>
                <input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Es. 7K2M9QRT" />
                {codeState.status === 'checking' ? (
                  <div className="t-meta">Verifica del codice…</div>
                ) : null}
                {codeState.status === 'valid' ? (
                  <div className="notice ok" style={{ marginTop: 8 }}>
                    {codeState.campaign ? (
                      <>
                        Codice campagna <b>{codeState.campaign.kindLabel}</b> — {codeState.campaign.name},
                        referente <b>{codeState.referrerName}</b>. Il referral sarà collegato al tuo account.
                        {!codeState.campaign.acceptsInvites ? (
                          <div className="t-meta" style={{ marginTop: 4 }}>
                            Campagna conclusa o in pausa: l’iscrizione resta valida ma il premio potrebbe non essere erogato.
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <>
                        Invitato da <b>{codeState.referrerName}</b>: il referral sarà collegato al tuo account.
                      </>
                    )}
                  </div>
                ) : null}
                {codeState.status === 'invalid' ? (
                  <div className="notice err" style={{ marginTop: 8 }}>
                    Codice non valido ({codeState.message}). Puoi iscriverti lo stesso e collegarlo dopo dal profilo.
                  </div>
                ) : null}
              </div>
            </div>
            {error ? <div className="notice err" style={{ marginTop: 12 }}>{error}</div> : null}
            {done ? <div className="notice ok" style={{ marginTop: 12 }}>{done}</div> : null}
            {warning ? <div className="notice err" style={{ marginTop: 12 }}>{warning}</div> : null}
            <button className="btn primary" style={{ marginTop: 16 }} disabled={busy || !name.trim() || !email.trim()} onClick={submit}>
              {busy ? 'Registrazione…' : 'Crea account e inizia a votare'}
            </button>
            <p style={{ fontSize: 12, fontWeight: 600, marginTop: 12 }}>
              Registrandoti accetti il regolamento del concorso. Il referral si valida solo
              quando voti o pubblichi una variante (anti-frode: niente auto-referral). Se
              dimentichi il codice, puoi collegarlo entro 14 giorni dal profilo.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="wrap section">Caricamento…</div>}>
      <RegisterForm />
    </Suspense>
  );
}
