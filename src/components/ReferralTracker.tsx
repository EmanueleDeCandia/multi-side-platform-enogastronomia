'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { TIER_LABELS } from '@/lib/labels';
import type { Tier } from '@/lib/types';

interface TrackerData {
  user: { referral_code: string; status_tier: Tier | null; xp_points: number };
  stats: { directValidated: number; depth2Validated: number; vipInNetwork: boolean; totalValidated: number };
  hasVote: boolean;
  referralCode: string;
  referralLink: string;
}

const TIERS: Tier[] = ['active_voter', 'taste_ambassador', 'territory_patron', 'charismatic_taste'];

export default function ReferralTracker({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<TrackerData | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const load = () =>
    api<TrackerData>('/api/referral/me')
      .then(setData)
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  if (error) return <div className="notice err">{error}</div>;
  if (!data) return <div className="notice info">Caricamento tracker referral…</div>;

  const { stats, user } = data;
  const currentIdx = user.status_tier ? TIERS.indexOf(user.status_tier) : -1;
  const link = typeof window !== 'undefined' ? `${window.location.origin}${data.referralLink}` : data.referralLink;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="tracker">
      <div className="panel-head">
        <h3>Il tuo percorso referral</h3>
        <span style={{ marginLeft: 'auto', fontWeight: 900 }}>{user.xp_points} XP</span>
      </div>
      <div className="panel-body">
        <div className="tier-steps">
          {TIERS.map((t, i) => (
            <div key={t} className={`tier-step ${i < currentIdx ? 'done' : i === currentIdx ? 'done' : i === currentIdx + 1 ? 'next' : ''}`}>
              {TIER_LABELS[t]}
            </div>
          ))}
        </div>

        <div className="progress-row">
          <div className="pr-label">
            <span>Medaglia di partecipazione — 1 voto validato</span>
            <span>{data.hasVote ? 'Sbloccata' : '0/1'}</span>
          </div>
          <div className="progress-track">
            <div style={{ width: data.hasVote ? '100%' : '0%' }} />
          </div>
        </div>

        <div className="progress-row">
          <div className="pr-label">
            <span>Sconto 20% — Ambasciatore del Gusto</span>
            <span>{Math.min(stats.directValidated, 5)}/5 amici</span>
          </div>
          <div className="progress-track">
            <div className="blue" style={{ width: `${Math.min(100, (stats.directValidated / 5) * 100)}%` }} />
          </div>
        </div>

        <div className="progress-row">
          <div className="pr-label">
            <span>Pernottamento gratuito — Mecenate del Territorio</span>
            <span>{Math.min(stats.directValidated, 10)}/10 amici</span>
          </div>
          <div className="progress-track">
            <div className="purple" style={{ width: `${Math.min(100, (stats.directValidated / 10) * 100)}%` }} />
          </div>
        </div>

        <div className="progress-row">
          <div className="pr-label">
            <span>Carismatico del Gusto — impatto qualitativo</span>
            <span>
              2° livello: {stats.depth2Validated}/3 · VIP/Chef: {stats.vipInNetwork ? 'Sì' : 'No'}
            </span>
          </div>
          <div className="progress-track">
            <div style={{ width: `${Math.min(100, ((stats.depth2Validated + (stats.vipInNetwork ? 3 : 0)) / 3) * 100)}%` }} />
          </div>
        </div>

        {!compact ? (
          <>
            <p style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.5, margin: '6px 0 12px' }}>
              Condividi il tuo link: quando un amico si registra e vota (o pubblica una variante),
              il referral si valida e la tua rete cresce. Gli amici di 2° livello e i VIP/Chef
              portati nel concorso ti avvicinano allo status Carismatico del Gusto.
            </p>
            <div className="referral-link-box">
              <input readOnly value={link} aria-label="Link referral personale" />
              <button className="btn small yellow" onClick={copy}>
                {copied ? 'Copiato' : 'Copia link'}
              </button>
            </div>
            <p style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', marginTop: 12 }}>
              Codice referral: {data.referralCode}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
