'use client';

import { useEffect, useState } from 'react';
import { getDeviceId } from '@/lib/client';

interface Assignment {
  variant: 'A' | 'B';
  label: string;
  headline: string;
  welcome_pct: number;
  split_b_pct: number;
  repeated: boolean;
}

/**
 * MF-12: sulla landing di campagna il visitatore vede la variante A/B assegnata
 * in modo stabile al suo device. L'esposizione viene registrata dal server una
 * sola volta per visitatore.
 */
export default function CampaignVariantBanner({
  campaignId,
  fallbackHeadline,
  fallbackPct,
}: {
  campaignId: string;
  fallbackHeadline: string;
  fallbackPct: number;
}) {
  const [assignment, setAssignment] = useState<Assignment | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/campaigns/${campaignId}/experiment/assign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: getDeviceId() }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { experiment?: Assignment | null } | null) => {
        if (!cancelled && d?.experiment) setAssignment(d.experiment);
      })
      .catch(() => {
        /* resta la copy di fallback */
      });
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  const headline = assignment?.headline ?? fallbackHeadline;
  const pct = assignment?.welcome_pct ?? fallbackPct;

  return (
    <>
      <p className="hero-sub">{headline}</p>
      <div className="referral-badges" style={{ marginBottom: 18 }}>
        <span className="mode-tag" style={{ background: 'var(--yellow)' }}>
          Premio di benvenuto -{pct}%
        </span>
        {assignment ? (
          <span className="mode-tag" style={{ background: 'var(--cyan)' }}>
            Variante {assignment.variant} · {assignment.label}
          </span>
        ) : null}
      </div>
    </>
  );
}
