'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';
import BookingPanel from '@/components/BookingPanel';

interface Stop {
  order: number;
  province: string;
  venue: { id: string; name: string; town: string; type: string } | null;
  recipe: { id: string; title: string; province_origin: string; origin_town: string };
  experience: { id: string; title: string; category: number; price_eur: number; booked: number; capacity: number } | null;
}

interface Itinerary {
  generated_from: 'voted_recipes' | 'leaderboard';
  votedRecipes: number;
  provincesCovered: string[];
  stops: Stop[];
  totalPrice: number;
}

const PROVINCE_NAMES: Record<string, string> = {
  PU: 'Pesaro-Urbino',
  AN: 'Ancona',
  MC: 'Macerata',
  FM: 'Fermo',
  AP: 'Ascoli Piceno',
};

export default function ItineraryPage() {
  const [data, setData] = useState<Itinerary | null>(null);
  const [categories, setCategories] = useState<Record<string, string>>({});
  const [hasPrizeLevel, setHasPrizeLevel] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ itinerary: Itinerary; categories: Record<string, string>; prizeDiscount: boolean }>('/api/itinerary')
      .then((d) => {
        setData(d.itinerary);
        setCategories(d.categories);
        setHasPrizeLevel(d.prizeDiscount);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <section className="section"><div className="wrap"><div className="notice err">{error}</div></div></section>;
  if (!data) return <section className="section"><div className="wrap">Generazione dell&apos;itinerario…</div></section>;

  return (
    <>
      <section className="referral-hero">
        <div className="wrap">
          <span className="hero-kicker">Funnel turistico · itinerario inter-provinciale</span>
          <h1>
            Il tuo<br />
            <span className="outline">itinerario</span>
          </h1>
          <p className="hero-sub">
            {data.generated_from === 'voted_recipes'
              ? `Generato dalle ${data.votedRecipes} ricette che hai votato: una tappa per provincia, con l'esperienza collegata a ogni piatto.`
              : 'Nessun voto ancora: ecco un itinerario dalla vetta della classifica, pronto da personalizzare votando le ricette.'}
          </p>
          <div className="referral-badges">
            <span className="mode-tag" style={{ background: '#fff' }}>{data.stops.length} tappe</span>
            <span className="mode-tag" style={{ background: 'var(--yellow)' }}>
              {data.provincesCovered.map((p) => PROVINCE_NAMES[p] ?? p).join(' · ')}
            </span>
            <span className="mode-tag" style={{ background: 'var(--cyan)' }}>da €{data.totalPrice}</span>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="itinerary">
            {data.stops.map((stop) => (
              <article className="stop" key={`${stop.order}-${stop.recipe.id}`}>
                <div className="stop-head">
                  <span className="stop-num">{stop.order}</span>
                  <div>
                    <div className="t-meta">{PROVINCE_NAMES[stop.province] ?? stop.province} · {stop.province}</div>
                    <h3>{stop.recipe.title}</h3>
                  </div>
                </div>
                <div className="stop-body">
                  <div>
                    <b>{stop.venue?.name ?? 'Struttura aderente'}</b>
                    <div className="t-meta">
                      {stop.venue ? `${stop.venue.town} · ${stop.venue.type}` : 'Circuito regionale'} · {stop.recipe.origin_town}
                    </div>
                    <Link className="btn small" href={`/ricetta/${stop.recipe.id}`} style={{ marginTop: 10 }}>
                      Apri la ricetta
                    </Link>
                  </div>
                  <div>
                    {stop.experience ? (
                      <>
                        <div className="mode-tag" style={{ background: 'var(--paper-2)' }}>
                          Categoria {stop.experience.category} · {categories[String(stop.experience.category)] ?? 'Esperienza'}
                        </div>
                        <div style={{ fontWeight: 900, margin: '8px 0 2px' }}>{stop.experience.title}</div>
                        <div className="t-meta">
                          €{stop.experience.price_eur} · {stop.experience.booked}/{stop.experience.capacity} posti
                        </div>
                        <div style={{ marginTop: 10 }}>
                          <BookingPanel experienceId={stop.experience.id} title={stop.experience.title} priceEur={stop.experience.price_eur} prizeDiscount={hasPrizeLevel} />
                        </div>
                      </>
                    ) : (
                      <div className="empty">Nessuna esperienza collegata a questa tappa</div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>

          {data.stops.length === 0 ? <div className="empty">Vota almeno una ricetta per generare l&apos;itinerario</div> : null}

          <div className="challenge-banner" style={{ marginTop: 26 }}>
            <div>
              <span className="challenge-tag">Porta la rete sul territorio</span>
              <h3 style={{ margin: '6px 0 4px' }}>Invita amici e riscatta i premi in viaggio</h3>
              <p>
                Con 5 amici validati sblocchi lo sconto 20% (spendibile nelle strutture delle
                ricette votate), con 10 il pernottamento gratuito nel circuito.
              </p>
            </div>
            <Link className="btn primary" href="/referral">Apri il referral hub</Link>
          </div>
        </div>
      </section>
    </>
  );
}
