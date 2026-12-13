'use client';

import { useState } from 'react';
import { api } from '@/lib/client';
import type { Ingredient } from '@/lib/types';

interface Props {
  recipeId: string;
  baseIngredients: Ingredient[];
  baseTechniques: string[];
}

const TECHNIQUE_OPTIONS = [
  'Sfoglatura a mano',
  'Cottura al forno',
  'Cottura lenta',
  'Fermentazione',
  'Affumicatura a freddo',
  'Formatura diversa',
  'Mantecatura a freddo',
  'Brasatura in umido',
  'Ragù vegetale',
  'Cottura su pietra',
];

export default function UgcComposer({ recipeId, baseIngredients, baseTechniques }: Props) {
  const [title, setTitle] = useState('');
  const [ingredients, setIngredients] = useState<Ingredient[]>(baseIngredients);
  const [techniques, setTechniques] = useState<string[]>(baseTechniques);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  const updateIng = (idx: number, patch: Partial<Ingredient>) =>
    setIngredients((rows) => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const toggleTechnique = (t: string) =>
    setTechniques((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  const publish = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api<{ variation: { id: string }; newBadge: { label: string } | null }>('/api/ugc', {
        method: 'POST',
        body: JSON.stringify({
          base_recipe_id: recipeId,
          title,
          modified_ingredients: ingredients,
          modified_techniques: techniques,
          tasting_notes: notes,
          media_urls: [],
        }),
      });
      setDone(
        `Variante pubblicata. ${d.newBadge ? `Nuovo status: ${d.newBadge.label}.` : 'Con 2 varianti diventi Community Chef.'}`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="ugc-title">Titolo della tua variante</label>
          <input id="ugc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Es. Variante plant-based con funghi porcini" />
        </div>
        {ingredients.map((ing, idx) => (
          <div className="field" key={idx}>
            <label>Ingrediente {idx + 1} (sostituisci o aggiungi)</label>
            <input value={ing.name} onChange={(e) => updateIng(idx, { name: e.target.value })} placeholder="Nome ingrediente" />
            <input value={ing.producer} onChange={(e) => updateIng(idx, { producer: e.target.value })} placeholder="Produttore marchigiano" />
            <select value={ing.certification ?? ''} onChange={(e) => updateIng(idx, { certification: (e.target.value || null) as Ingredient['certification'] })}>
              <option value="">Nessuna certificazione</option>
              <option value="DOP">DOP</option>
              <option value="IGP">IGP</option>
              <option value="Slow Food">Slow Food</option>
              <option value="Locale">Locale</option>
            </select>
            <button className="btn small" onClick={() => setIngredients((rows) => rows.filter((_, i) => i !== idx))}>
              Rimuovi
            </button>
          </div>
        ))}
        <div className="field full">
          <button className="btn small" onClick={() => setIngredients((rows) => [...rows, { name: '', producer: '', certification: null, province: 'AN' }])}>
            + Aggiungi ingrediente
          </button>
        </div>
        <div className="field full">
          <label>Tecniche usate (puoi cambiarle rispetto all\u2019originale)</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {TECHNIQUE_OPTIONS.map((t) => (
              <label key={t} className="check-row" style={{ border: '1.5px solid var(--ink)', padding: '6px 10px', background: techniques.includes(t) ? 'var(--yellow)' : '#fff' }}>
                <input type="checkbox" checked={techniques.includes(t)} onChange={() => toggleTechnique(t)} />
                {t}
              </label>
            ))}
          </div>
        </div>
        <div className="field full">
          <label htmlFor="ugc-notes">Note sensoriali di degustazione</label>
          <textarea id="ugc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Profumi, consistenze, equilibrio…" />
        </div>
      </div>
      {error ? <div className="notice err" style={{ marginTop: 12 }}>{error}</div> : null}
      {done ? <div className="notice ok" style={{ marginTop: 12 }}>{done}</div> : null}
      <button className="btn primary" style={{ marginTop: 14 }} disabled={busy || !title.trim()} onClick={publish}>
        {busy ? 'Pubblicazione…' : 'Pubblica la variante Re-Cook'}
      </button>
    </div>
  );
}
