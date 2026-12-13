'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/client';
import type { Ingredient } from '@/lib/types';

interface Props {
  recipeId: string;
  baseIngredients: Ingredient[];
  baseTechniques: string[];
  challengeId?: string | null;
  challengeTitle?: string | null;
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

const PROVINCES: Ingredient['province'][] = ['PU', 'AN', 'MC', 'FM', 'AP'];

const CERTIFICATIONS: Array<NonNullable<Ingredient['certification']>> = ['DOP', 'IGP', 'DOCG', 'DOC', 'Slow Food', 'Locale'];

export default function UgcComposer({
  recipeId,
  baseIngredients,
  baseTechniques,
  challengeId = null,
  challengeTitle = null,
}: Props) {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [ingredients, setIngredients] = useState<Ingredient[]>(baseIngredients);
  const [techniques, setTechniques] = useState<string[]>(baseTechniques);
  const [notes, setNotes] = useState('');
  const [media, setMedia] = useState<string[]>([]);
  const [mediaDraft, setMediaDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; title: string; badge: string | null } | null>(null);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  // Le tecniche della ricetta base possono non essere nel preset: vanno
  // comunque mostrate come selezionate, altrimenti l'utente le perde.
  const techniqueOptions = Array.from(new Set([...TECHNIQUE_OPTIONS, ...baseTechniques]));

  const updateIng = (idx: number, patch: Partial<Ingredient>) =>
    setIngredients((rows) => rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const toggleTechnique = (t: string) =>
    setTechniques((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  const baseNames = new Set(baseIngredients.map((i) => i.name.trim().toLowerCase()));
  const addedIngredients = ingredients.filter((i) => i.name.trim() && !baseNames.has(i.name.trim().toLowerCase()));
  const validIngredients = ingredients.filter((i) => i.name.trim());
  const canPublish = title.trim().length >= 3 && validIngredients.length > 0 && !busy;

  const blockReason = !title.trim()
    ? 'Aggiungi un titolo (almeno 3 caratteri) per pubblicare'
    : title.trim().length < 3
      ? 'Il titolo deve avere almeno 3 caratteri'
      : validIngredients.length === 0
        ? 'Serve almeno un ingrediente con il nome'
        : '';

  const publish = async () => {
    setTouched(true);
    if (!canPublish) return;
    setBusy(true);
    setError('');
    setDone(null);
    try {
      const d = await api<{ variation: { id: string; title: string }; newBadge: { label: string } | null }>('/api/ugc', {
        method: 'POST',
        body: JSON.stringify({
          base_recipe_id: recipeId,
          title: title.trim(),
          modified_ingredients: validIngredients.map((i) => ({
            name: i.name.trim(),
            producer: (i.producer ?? '').trim(),
            certification: i.certification ?? null,
            province: i.province,
            quantity: i.quantity,
          })),
          modified_techniques: techniques,
          tasting_notes: notes.trim(),
          media_urls: media.map((m) => m.trim()).filter(Boolean),
          challenge_id: challengeId,
        }),
      });
      setDone({ id: d.variation.id, title: d.variation.title, badge: d.newBadge?.label ?? null });
      setTitle('');
      setNotes('');
      // Aggiorna la scheda (elenco varianti) senza ricaricare la pagina
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {challengeId && challengeTitle ? (
        <div className="challenge-banner" style={{ marginBottom: 14 }}>
          <div>
            <span className="challenge-tag">Sfida di Variazione</span>
            <b style={{ display: 'block', fontSize: 16, marginTop: 4 }}>{challengeTitle}</b>
            <span style={{ fontSize: 12, fontWeight: 700 }}>
              La variante partecipa alla sfida della struttura: se vince diventa fuori-menu con il tuo nome.
            </span>
          </div>
        </div>
      ) : null}
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="ugc-title">Titolo della tua variante</label>
          <input
            id="ugc-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Es. Variante plant-based con funghi porcini"
            aria-describedby={touched && title.trim().length < 3 ? 'ugc-title-err' : undefined}
          />
          {touched && title.trim().length < 3 ? (
            <span id="ugc-title-err" style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase' }}>
              Titolo obbligatorio (min. 3 caratteri)
            </span>
          ) : null}
        </div>

        <div className="field full">
          <label>Ingredienti: puoi mantenere, sostituire o aggiungere</label>
          <p style={{ fontSize: 12, fontWeight: 600, margin: '0 0 4px' }}>
            Precaricati dalla ricetta del ristoratore. Cambia nome o produttore per sostituire un
            ingrediente; usa il pulsante in fondo per aggiungerne uno nuovo.
          </p>
        </div>

        {ingredients.map((ing, idx) => (
          <div className="field" key={idx}>
            <label htmlFor={`ing-name-${idx}`}>Ingrediente {idx + 1}</label>
            <input
              id={`ing-name-${idx}`}
              value={ing.name}
              onChange={(e) => updateIng(idx, { name: e.target.value })}
              placeholder="Nome ingrediente"
              aria-label={`Nome ingrediente ${idx + 1}`}
            />
            <input
              value={ing.producer}
              onChange={(e) => updateIng(idx, { producer: e.target.value })}
              placeholder="Produttore marchigiano"
              aria-label={`Produttore ingrediente ${idx + 1}`}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                value={ing.certification ?? ''}
                onChange={(e) => updateIng(idx, { certification: (e.target.value || null) as Ingredient['certification'] })}
                aria-label={`Certificazione ingrediente ${idx + 1}`}
              >
                <option value="">Nessuna certificazione</option>
                {CERTIFICATIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={ing.province}
                onChange={(e) => updateIng(idx, { province: e.target.value as Ingredient['province'] })}
                aria-label={`Provincia ingrediente ${idx + 1}`}
              >
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <button
              className="btn small"
              onClick={() => setIngredients((rows) => rows.filter((_, i) => i !== idx))}
              disabled={ingredients.length === 1}
            >
              Rimuovi
            </button>
          </div>
        ))}

        <div className="field full">
          <button className="btn small" onClick={() => setIngredients((rows) => [...rows, { name: '', producer: '', certification: 'Locale', province: 'AN' }])}>
            + Aggiungi ingrediente
          </button>
        </div>

        <div className="field full">
          <label>Metodi culinari (tecniche originali già selezionate)</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {techniqueOptions.map((t) => (
              <label
                key={t}
                className="check-row"
                style={{
                  border: '1.5px solid var(--ink)',
                  padding: '6px 10px',
                  background: techniques.includes(t) ? 'var(--yellow)' : '#fff',
                  fontSize: 12,
                }}
              >
                <input type="checkbox" checked={techniques.includes(t)} onChange={() => toggleTechnique(t)} />
                {t}
              </label>
            ))}
          </div>
          <p style={{ fontSize: 12, fontWeight: 600, margin: '8px 0 0' }}>
            {techniques.length} tecniche selezionate
            {addedIngredients.length > 0 ? ` · ${addedIngredients.length} ingredienti nuovi rispetto all'originale` : ''}
          </p>
        </div>

        <div className="field full">
          <label htmlFor="ugc-media">Foto o video dell&apos;esecuzione (URL)</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="ugc-media"
              value={mediaDraft}
              onChange={(e) => setMediaDraft(e.target.value)}
              placeholder="https://… immagine o video dell'impiattamento"
              style={{ flex: 1, minWidth: 240 }}
            />
            <button
              className="btn small"
              disabled={!mediaDraft.trim()}
              onClick={() => {
                setMedia((cur) => [...cur, mediaDraft.trim()]);
                setMediaDraft('');
              }}
            >
              Aggiungi media
            </button>
          </div>
          {media.length > 0 ? (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12, fontWeight: 700 }}>
              {media.map((m, i) => (
                <li key={`${m}-${i}`} style={{ marginBottom: 4 }}>
                  <span className="mono">{m}</span>{' '}
                  <button className="btn small" onClick={() => setMedia((cur) => cur.filter((_, idx) => idx !== i))}>
                    Rimuovi
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ fontSize: 12, fontWeight: 600, margin: '8px 0 0' }}>
              La scheda tecnica della variante richiede almeno un media tra foto e video.
            </p>
          )}
        </div>

        <div className="field full">
          <label htmlFor="ugc-notes">Note sensoriali di degustazione</label>
          <textarea id="ugc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Profumi, consistenze, equilibrio…" />
        </div>
      </div>

      {error ? (
        <div className="notice err" style={{ marginTop: 12 }}>
          {error}{' '}
          <Link href="/iscriviti" style={{ textDecoration: 'underline' }}>
            Registrati
          </Link>{' '}
          oppure cambia utente demo in alto e riprova.
        </div>
      ) : null}

      {done ? (
        <div className="notice ok" style={{ marginTop: 12 }}>
          <b>«{done.title}» pubblicata.</b>{' '}
          {done.badge ? `Nuovo status: ${done.badge}.` : 'La variante è ora visibile in «Varianti della community» e vale 5 punti al ristoratore.'}{' '}
          <a href={`#ugc-${done.id}`} style={{ textDecoration: 'underline' }}>Vedi la variante</a>
        </div>
      ) : null}

      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 14, flexWrap: 'wrap' }}>
        <button className="btn primary" disabled={!canPublish} onClick={publish} aria-busy={busy}>
          {busy ? 'Pubblicazione…' : 'Pubblica la variante Re-Cook'}
        </button>
        {blockReason ? (
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>{blockReason}</span>
        ) : (
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>
            +50 XP · variante conteggiata nel punteggio del ristoratore
          </span>
        )}
      </div>
    </div>
  );
}
