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

  useEffect(() => {
    const r = params.get('ref');
    if (r) setRef(r);
  }, [params]);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ user: { id: string; referral_code: string }; edge: unknown }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, referral_code: ref || undefined }),
      });
      setCurrentUserId(d.user.id);
      setDone(`Registrazione completata. Il tuo codice referral è ${d.user.referral_code}. ${d.edge ? 'Invito collegato al tuo referrer: vota per validarlo.' : ''}`);
      setTimeout(() => router.push('/profilo'), 1600);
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
                <input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Es. A1B2C3" />
              </div>
            </div>
            {error ? <div className="notice err" style={{ marginTop: 12 }}>{error}</div> : null}
            {done ? <div className="notice ok" style={{ marginTop: 12 }}>{done}</div> : null}
            <button className="btn primary" style={{ marginTop: 16 }} disabled={busy || !name.trim() || !email.trim()} onClick={submit}>
              {busy ? 'Registrazione…' : 'Crea account e inizia a votare'}
            </button>
            <p style={{ fontSize: 12, fontWeight: 600, marginTop: 12 }}>
              Registrandoti accetti il regolamento del concorso. Il referral si valida solo
              quando voti o pubblichi una variante (anti-frode: niente auto-referral).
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
