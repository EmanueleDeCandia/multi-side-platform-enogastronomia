'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/client';
import ReferralTracker from './ReferralTracker';
import InlineClaim from './InlineClaim';

interface VoteResponse {
  ok: boolean;
  tier: string | null;
  newVouchers: Array<{ reward_type: string; id: string }>;
  newBadges: Array<{ label: string }>;
  referralValidated: boolean;
}

export default function VotePanel({ recipeId, title }: { recipeId: string; title: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<VoteResponse | null>(null);
  const [error, setError] = useState('');
  const [surveyAnswer, setSurveyAnswer] = useState('');
  const [surveyDone, setSurveyDone] = useState(false);

  const vote = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<VoteResponse>('/api/vote', {
        method: 'POST',
        body: JSON.stringify({ recipe_id: recipeId }),
      });
      setResult(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendSurvey = async () => {
    if (!surveyAnswer) return;
    try {
      await api('/api/lab/survey', {
        method: 'POST',
        body: JSON.stringify({
          context: 'post_vote',
          question: 'Cosa ti ha spinto a votare questa ricetta?',
          answer: surveyAnswer,
        }),
      });
      setSurveyDone(true);
    } catch {
      setSurveyDone(true);
    }
  };

  return (
    <div>
      <button className="btn primary" onClick={vote} disabled={busy} style={{ width: '100%', justifyContent: 'center' }}>
        {busy ? 'Voto in corso…' : `Vota: ${title}`}
      </button>
      {error ? <div className="notice err" style={{ marginTop: 12 }}>{error}</div> : null}
      {result ? (
        <div style={{ marginTop: 16 }}>
          <div className="notice ok">
            Voto registrato. {result.referralValidated ? 'Il tuo referral si è validato: la tua rete cresce.' : ''}
            {result.newVouchers.length > 0
              ? ` Nuovo voucher sbloccato: ${result.newVouchers.map((v) => v.reward_type).join(', ')}.`
              : ''}
            {result.newBadges.length > 0 ? ` Nuovi badge: ${result.newBadges.map((b) => b.label).join(', ')}.` : ''}
          </div>
          <div className="field" style={{ marginBottom: 14 }}>
            <label htmlFor="survey">Micro-survey (1 clic) — cosa ti ha spinto a votare?</label>
            <select id="survey" value={surveyAnswer} onChange={(e) => setSurveyAnswer(e.target.value)}>
              <option value="">Seleziona…</option>
              <option value="identità territoriale">Identità territoriale</option>
              <option value="ingredienti DOP/IGP">Ingredienti DOP/IGP</option>
              <option value="storia del piatto">Storia del piatto</option>
              <option value="consiglio di un amico">Consiglio di un amico</option>
              <option value="esperienza turistica">Esperienza turistica collegata</option>
            </select>
            <button className="btn small" onClick={sendSurvey} disabled={!surveyAnswer || surveyDone}>
              {surveyDone ? 'Grazie, risposta registrata' : 'Invia risposta'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
            <Link className="btn small primary" href="/referral">Apri il grafo referral</Link>
            <Link className="btn small" href="/#esperienze">Prenota un&apos;esperienza</Link>
          </div>
          <InlineClaim />
          <ReferralTracker compact />
        </div>
      ) : null}
    </div>
  );
}
