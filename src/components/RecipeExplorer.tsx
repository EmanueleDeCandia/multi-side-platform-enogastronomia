'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import { PROVINCE_NAMES, type Province } from '@/lib/types';

interface RecipeRow {
  id: string;
  title: string;
  province_origin: Province;
  origin_town: string;
  mode: 'contest' | 'menu_lab';
  story: string;
  venue: { name: string; town: string } | null;
  scores: { votes: number; technicalAvg: number; ugcCount: number; composite: number };
}

const PROVINCES: Array<Province | 'ALL'> = ['ALL', 'PU', 'AN', 'MC', 'FM', 'AP'];

export default function RecipeExplorer() {
  const [rows, setRows] = useState<RecipeRow[]>([]);
  const [province, setProvince] = useState<Province | 'ALL'>('ALL');
  const [mode, setMode] = useState<'ALL' | 'contest' | 'menu_lab'>('ALL');
  const [q, setQ] = useState('');

  const load = () => {
    const params = new URLSearchParams();
    if (province !== 'ALL') params.set('province', province);
    if (mode !== 'ALL') params.set('mode', mode);
    if (q) params.set('q', q);
    api<{ recipes: RecipeRow[] }>(`/api/recipes?${params.toString()}`)
      .then((d) => setRows(d.recipes))
      .catch(() => {});
  };

  useEffect(load, [province, mode]);

  return (
    <div>
      <div className="filters">
        {PROVINCES.map((p) => (
          <button key={p} className={province === p ? 'active' : ''} onClick={() => setProvince(p)}>
            {p === 'ALL' ? 'Tutte le province' : PROVINCE_NAMES[p]}
          </button>
        ))}
        <button className={mode === 'ALL' ? 'active' : ''} onClick={() => setMode('ALL')}>
          Tutte
        </button>
        <button className={mode === 'contest' ? 'active' : ''} onClick={() => setMode('contest')}>
          In gara
        </button>
        <button className={mode === 'menu_lab' ? 'active' : ''} onClick={() => setMode('menu_lab')}>
          Menu Lab
        </button>
        <input
          placeholder="Cerca piatto o borgo…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load()}
          aria-label="Cerca ricetta"
        />
        <button onClick={load}>Cerca</button>
      </div>

      <div className="grid-recipes">
        {rows.map((r, i) => (
          <article key={r.id} className="recipe-card">
            <div className="rc-top">
              <span className="rc-rank">Posizione {i + 1} · Punteggio {r.scores.composite}</span>
              <h3>{r.title}</h3>
              <div className="rc-origin">
                {r.origin_town} · {PROVINCE_NAMES[r.province_origin]}
                {r.venue ? ` — ${r.venue.name}` : ''}
              </div>
            </div>
            <div className="rc-body">
              <p className="rc-story">{r.story}</p>
              <div className="rc-scores">
                <div>
                  <b>{r.scores.votes}</b>
                  <span>Voti</span>
                </div>
                <div>
                  <b>{r.scores.technicalAvg || '—'}</b>
                  <span>Giuria tecnica</span>
                </div>
                <div>
                  <b>{r.scores.ugcCount}</b>
                  <span>Varianti UGC</span>
                </div>
              </div>
              <span className={`mode-tag ${r.mode === 'contest' ? 'mode-contest' : 'mode-menu_lab'}`}>
                {r.mode === 'contest' ? 'Concorso' : 'Menu Lab'}
              </span>
            </div>
            <div className="rc-foot">
              <Link className="btn small primary" href={`/ricetta/${r.id}`}>
                Scheda e voto
              </Link>
            </div>
          </article>
        ))}
      </div>
      {rows.length === 0 ? <div className="empty">Nessuna ricetta con questi filtri</div> : null}
    </div>
  );
}
