import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { db } from '@/lib/store';
import { hasPrizeDiscount, recipeScores } from '@/lib/service';
import { PROVINCE_NAMES } from '@/lib/types';
import VotePanel from '@/components/VotePanel';
import UgcComposer from '@/components/UgcComposer';
import BookingPanel from '@/components/BookingPanel';
import QrCode from '@/components/QrCode';
import { signToken } from '@/lib/domain';

export const dynamic = 'force-dynamic';

function certClass(c: string | null): string {
  if (!c) return 'cert-Locale';
  if (c === 'Slow Food') return 'cert-SlowFood';
  return `cert-${c}`;
}

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const state = db();
  const currentUserId = (await headers()).get('x-user-id');
  const currentUser = state.users.find((u) => u.id === currentUserId) ?? null;
  const prizeDiscount = currentUser ? hasPrizeDiscount(currentUser) : false;
  const recipe = state.recipes.find((r) => r.id === id);
  if (!recipe) notFound();
  const venue = state.venues.find((v) => v.id === recipe.venue_id) ?? null;
  const scores = recipeScores(state, id);
  const ugc = state.ugcVariations.filter((u) => u.base_recipe_id === id);
  const evaluations = state.evaluations.filter((e) => e.recipe_id === id);
  const experiences = state.experiences.filter((e) => e.linked_recipe_ids.includes(id));
  const qrToken = signToken({ kind: 'table_qr', venue_id: recipe.venue_id, recipe_id: id });
  const challenge = state.variationChallenges.find((c) => c.recipe_id === id && c.status === 'open') ?? null;
  const challengeEntries = challenge ? ugc.filter((u) => u.challenge_id === challenge.id) : [];
  const closedChallenges = state.variationChallenges
    .filter((c) => c.recipe_id === id && c.status === 'closed' && c.winner_ugc_id)
    .map((c) => ({ challenge: c, winner: ugc.find((u) => u.id === c.winner_ugc_id) ?? null }));

  return (
    <>
      <section className="recipe-hero">
        <div className="wrap">
          <Link href="/#ricette" style={{ fontWeight: 900, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 }}>
            ← Tutte le ricette
          </Link>
          <h1>{recipe.title}</h1>
          <p className="story">{recipe.story}</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className={`mode-tag ${recipe.mode === 'contest' ? 'mode-contest' : 'mode-menu_lab'}`}>
              {recipe.mode === 'contest' ? 'Concorso' : 'Menu Lab'}
            </span>
            <span className="mode-tag" style={{ background: '#fff' }}>
              {recipe.origin_town} · {PROVINCE_NAMES[recipe.province_origin]}
            </span>
            {venue ? (
              <span className="mode-tag" style={{ background: 'var(--yellow)' }}>
                {venue.name} · {venue.town}
              </span>
            ) : null}
            {recipe.allergens.length > 0 ? (
              <span className="mode-tag" style={{ background: '#fff' }}>Allergeni: {recipe.allergens.join(', ')}</span>
            ) : null}
          </div>
        </div>
      </section>

      {challenge ? (
        <section className="wrap" style={{ paddingTop: 22 }}>
          <div className="challenge-banner">
            <div style={{ flex: 1, minWidth: 240 }}>
              <span className="challenge-tag">Sfida di Variazione · {challengeEntries.length} varianti in gara</span>
              <h3>{challenge.title}</h3>
              <p>{challenge.brief}</p>
              <p className="t-meta">Scadenza {new Date(challenge.deadline).toLocaleDateString('it-IT')} · la struttura sceglie la migliore e la mette fuori-menu con menzione dell&apos;autore</p>
            </div>
            <a className="btn primary" href="#composer">Partecipa alla sfida</a>
          </div>
        </section>
      ) : null}

      <section className="section">
        <div className="wrap two-col">
          <div>
            {/* Mappa ingredienti e produttori */}
            <div className="panel">
              <div className="panel-head">
                <h3>Mappa ingredienti e produttori</h3>
              </div>
              <div className="panel-body">
                {recipe.ingredients.map((ing, i) => (
                  <div className="ingredient-row" key={i}>
                    <div>
                      <div className="i-name">{ing.name} {ing.quantity ? <span style={{ fontWeight: 600, fontSize: 12 }}>({ing.quantity})</span> : null}</div>
                      <div className="i-meta">{ing.producer} · {PROVINCE_NAMES[ing.province]}</div>
                    </div>
                    {ing.certification ? <span className={`cert-tag ${certClass(ing.certification)}`}>{ing.certification}</span> : null}
                  </div>
                ))}
                <p style={{ fontSize: 13, fontWeight: 700, marginTop: 12 }}>
                  Tecniche: {recipe.techniques.join(' · ')}
                </p>
                {recipe.fuori_menu.length > 0 ? (
                  <div className="notice ok" style={{ marginTop: 10 }}>
                    Fuori-menu adottato dalla struttura: {recipe.fuori_menu.join(' · ')}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Varianti UGC */}
            <div className="panel">
              <div className="panel-head">
                <h3>Varianti della community — Re-Cook Challenge</h3>
                <span style={{ marginLeft: 'auto', fontWeight: 900 }}>{ugc.length} varianti</span>
              </div>
              <div className="panel-body">
                {ugc.length === 0 ? (
                  <div className="empty">Nessuna variante ancora: sii il primo a reinterpretare questo piatto</div>
                ) : (
                  ugc.map((u) => {
                    const author = state.users.find((x) => x.id === u.author_user_id);
                    const baseNames = new Set(recipe.ingredients.map((i) => i.name.toLowerCase()));
                    const changed = u.modified_ingredients.filter((i) => !baseNames.has(i.name.toLowerCase()));
                    return (
                      <div className="ugc-card" key={u.id} id={`ugc-${u.id}`}>
                        <h4>{u.title}</h4>
                        <div className="by">
                          di {author?.name ?? 'Utente'} · {u.likes} apprezzamenti
                          {u.adopted_by_venue ? <span className="adopted-tag" style={{ marginLeft: 8 }}>Fuori-menu adottato</span> : null}
                          {closedChallenges.some((c) => c.challenge.winner_ugc_id === u.id) ? (
                            <span className="winner-tag" style={{ marginLeft: 8 }}>Variante vincitrice della sfida</span>
                          ) : u.challenge_id ? (
                            <span className="challenge-tag" style={{ marginLeft: 8 }}>In gara nella sfida</span>
                          ) : null}
                        </div>
                        <div className="diff-grid">
                          <div className="diff-col">
                            <h5>Originale del ristoratore</h5>
                            <ul>
                              {recipe.ingredients.map((i) => (
                                <li key={i.name}>{i.name}</li>
                              ))}
                            </ul>
                            <p style={{ fontSize: 12, fontWeight: 700, marginTop: 8 }}>Tecniche: {recipe.techniques.join(', ')}</p>
                          </div>
                          <div className="diff-col changed">
                            <h5>Variante UGC</h5>
                            <ul>
                              {u.modified_ingredients.map((i) => (
                                <li key={i.name}>
                                  {i.name}
                                  {changed.some((c) => c.name === i.name) ? ' (nuovo)' : ''}
                                </li>
                              ))}
                            </ul>
                            <p style={{ fontSize: 12, fontWeight: 700, marginTop: 8 }}>Tecniche: {u.modified_techniques.join(', ')}</p>
                          </div>
                        </div>
                        {u.tasting_notes ? <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>{u.tasting_notes}</p> : null}
                        {u.media_urls.length > 0 ? (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            {u.media_urls.map((m, i) => (
                              <a key={`${m}-${i}`} href={m} target="_blank" rel="noreferrer" className="mode-tag" style={{ background: 'var(--paper-2)' }}>
                                Media {i + 1}
                              </a>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Composer UGC */}
            <div className="panel" id="composer">
              <div className="panel-head">
                <h3>Crea la tua variante</h3>
              </div>
              <div className="panel-body">
                <UgcComposer
                  recipeId={recipe.id}
                  baseIngredients={recipe.ingredients}
                  baseTechniques={recipe.techniques}
                  challengeId={challenge?.id ?? null}
                  challengeTitle={challenge?.title ?? null}
                />
              </div>
            </div>

            {/* Recensioni opinion leader / chef */}
            <div className="panel">
              <div className="panel-head">
                <h3>Recensioni Opinion Leader e Chef</h3>
              </div>
              <div className="panel-body">
                {evaluations.length === 0 ? (
                  <div className="empty">Nessuna valutazione tecnica ancora — <Link href="/stampa" style={{ textDecoration: 'underline' }}>vai alla sezione stampa/pro</Link></div>
                ) : (
                  evaluations.map((e) => {
                    const ev = state.users.find((u) => u.id === e.evaluator_id);
                    return (
                      <div className="ugc-card" key={e.id}>
                        <h4>{ev?.name ?? 'Valutatore'} — {e.weighted_score}/100</h4>
                        <div className="by">{ev?.role.replace('_', ' ')}</div>
                        <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>{e.note}</p>
                        <div className="kv">
                          <div className="kv-box"><b>{e.criteria.territorial}</b><span>Territoriale</span></div>
                          <div className="kv-box"><b>{e.criteria.raw_materials}</b><span>Materie prime</span></div>
                          <div className="kv-box"><b>{e.criteria.technique}</b><span>Tecnica</span></div>
                          <div className="kv-box"><b>{e.criteria.balance}</b><span>Equilibrio</span></div>
                          <div className="kv-box"><b>{e.criteria.innovation}</b><span>Innovazione</span></div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Colonna conversione */}
          <div>
            <div className="panel">
              <div className="panel-head">
                <h3>Voto e referral</h3>
              </div>
              <div className="panel-body">
                <div className="score-duo" style={{ marginBottom: 16 }}>
                  <div className="score-box popular">
                    <b>{scores.votes}</b>
                    <span>Giuria popolare</span>
                  </div>
                  <div className="score-box technical">
                    <b>{scores.technicalAvg || '—'}</b>
                    <span>Giuria tecnica</span>
                  </div>
                </div>
                <VotePanel recipeId={recipe.id} title={recipe.title} />
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h3>Vota dal tavolo</h3>
              </div>
              <div className="panel-body" style={{ textAlign: 'center' }}>
                <QrCode value={`/t/${encodeURIComponent(qrToken)}`} size={150} label="QR tavolo — vota questa ricetta" />
                <p style={{ fontSize: 12, fontWeight: 600, marginTop: 10 }}>
                  I clienti in struttura scansionano, votano ed entrano nel funnel referral.
                </p>
              </div>
            </div>

            {closedChallenges.length > 0 ? (
              <div className="panel">
                <div className="panel-head">
                  <h3>Sfide concluse</h3>
                </div>
                <div className="panel-body">
                  {closedChallenges.map(({ challenge: c, winner }) => (
                    <div key={c.id} style={{ borderBottom: '1.5px solid var(--paper-2)', paddingBottom: 10, marginBottom: 10 }}>
                      <b style={{ fontSize: 14 }}>{c.title}</b>
                      <div className="t-meta">
                        {winner ? `Vincitrice: «${winner.title}» di ${state.users.find((u) => u.id === winner.author_user_id)?.name ?? 'utente'}` : 'Sfida chiusa'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="panel">
              <div className="panel-head">
                <h3>Esperienze collegate</h3>
              </div>
              <div className="panel-body">
                {experiences.length === 0 ? (
                  <div className="empty">Nessuna esperienza collegata</div>
                ) : (
                  experiences.map((e) => (
                    <div key={e.id} style={{ borderBottom: '1.5px solid var(--paper-2)', paddingBottom: 14, marginBottom: 14 }}>
                      <div style={{ fontWeight: 900, fontSize: 15 }}>{e.title}</div>
                      <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', margin: '4px 0 10px' }}>
                        Categoria {e.category} · €{e.price_eur} · {e.booked}/{e.capacity} posti
                      </div>
                      <BookingPanel experienceId={e.id} title={e.title} priceEur={e.price_eur} prizeDiscount={prizeDiscount} />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
