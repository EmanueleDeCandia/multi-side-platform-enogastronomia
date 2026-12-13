'use client';

import { useEffect, useRef, useState } from 'react';

export interface StatBar {
  value: number;
  label: string;
  sub?: string;
  color: string; // classe colore
  darkText: boolean;
  widthPct: number; // larghezza relativa della barra colorata
}

function useCountUp(target: number, duration = 1100): number {
  const [val, setVal] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [target, duration]);
  return val;
}

function Row({ bar }: { bar: StatBar }) {
  const v = useCountUp(bar.value);
  return (
    <div className="stat-bar-row">
      <div
        className={`stat-bar-fill ${bar.darkText ? 'dark' : 'light'}`}
        style={{ background: `var(--${bar.color})`, width: `${bar.widthPct}%` }}
      >
        +{v.toLocaleString('it-IT')}
      </div>
      <div className="stat-bar-label">
        <div>
          {bar.label}
          {bar.sub ? <small>{bar.sub}</small> : null}
        </div>
      </div>
    </div>
  );
}

export default function StatBars({ bars, claim }: { bars: StatBar[]; claim: string[] }) {
  return (
    <div className="stat-bars">
      <div className="stat-bars-side">
        <div className="arrow" aria-hidden="true">→</div>
        <div className="claim">
          {claim.map((line, i) => (
            <b key={i}>{line}</b>
          ))}
        </div>
      </div>
      <div>
        {bars.map((b, i) => (
          <Row key={i} bar={b} />
        ))}
      </div>
    </div>
  );
}
