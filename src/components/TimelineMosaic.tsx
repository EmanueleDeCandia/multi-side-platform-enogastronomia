'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client';
import type { TimelineIngredient } from '@/lib/types';
import { PROVINCE_NAMES } from '@/lib/types';

const MIN = 1987;
const MAX = 2025;

function certClass(c: string | null): string {
  if (!c) return 'cert-Locale';
  if (c === 'Slow Food') return 'cert-SlowFood';
  return `cert-${c}`;
}

export default function TimelineMosaic() {
  const [all, setAll] = useState<TimelineIngredient[]>([]);
  const [from, setFrom] = useState(MIN);
  const [to, setTo] = useState(MAX);

  useEffect(() => {
    api<{ ingredients: TimelineIngredient[] }>(`/api/ingredients?from=${MIN}&to=${MAX}`)
      .then((d) => setAll(d.ingredients))
      .catch(() => {});
  }, []);

  const visible = useMemo(
    () => all.filter((i) => i.periodStart <= to && i.periodEnd >= from),
    [all, from, to],
  );

  const fromPct = ((from - MIN) / (MAX - MIN)) * 100;
  const toPct = ((to - MIN) / (MAX - MIN)) * 100;

  return (
    <div>
      <div className="timeline-controls">
        <span className="year-pill">{from}</span>
        <div className="timeline-track">
          <div className="fill" style={{ left: `${fromPct}%`, width: `${toPct - fromPct}%` }} />
          <input
            type="range"
            min={MIN}
            max={MAX}
            value={from}
            aria-label="Anno iniziale"
            onChange={(e) => setFrom(Math.min(Number(e.target.value), to))}
          />
          <input
            type="range"
            min={MIN}
            max={MAX}
            value={to}
            aria-label="Anno finale"
            onChange={(e) => setTo(Math.max(Number(e.target.value), from))}
          />
        </div>
        <span className="year-pill">{to}</span>
      </div>
      <p style={{ fontWeight: 800, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.5, margin: '0 0 14px' }}>
        {visible.length} ingredienti nel periodo {from}–{to} — la tile cresce con la rarità del presidio
      </p>
      <div className="mosaic">
        {visible.map((ing) => {
          const span = ing.rarity === 3 ? 3 : ing.rarity === 2 ? 2 : 1;
          const rowSpan = ing.rarity === 3 ? 2 : 1;
          return (
            <div
              key={ing.id}
              className="mosaic-tile"
              style={{ gridColumn: `span ${span}`, gridRow: `span ${rowSpan}` }}
              title={`${ing.name} — ${ing.note}`}
            >
              <span className="t-years">
                {ing.periodStart}–{ing.periodEnd}
              </span>
              <div>
                <div className="t-name">{ing.name}</div>
                <div className="t-meta">{PROVINCE_NAMES[ing.province]} · {ing.producer}</div>
              </div>
              <div>
                {ing.certification ? <span className={`cert-tag ${certClass(ing.certification)}`}>{ing.certification}</span> : null}
                {ing.rarity === 3 ? <div className="t-note" style={{ marginTop: 6 }}>{ing.note}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
      {visible.length === 0 ? <div className="empty" style={{ marginTop: 12 }}>Nessun ingrediente nel periodo selezionato</div> : null}
    </div>
  );
}
