import type { Metadata } from 'next';
import Link from 'next/link';
import Header from '@/components/Header';
import './globals.css';

export const metadata: Metadata = {
  title: 'Marche in Tavola — Concorso Enogastronomico delle Marche',
  description:
    'Piattaforma multi-sided per l\u2019enogastronomia marchigiana: concorsi tra ristoratori, referral virale, Re-Cook Challenge UGC, stampa e funnel turistico nelle 5 province.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="it">
      <body>
        <Header />
        <main>{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <div>
              <div className="f-brand">Marche in Tavola</div>
              <p>
                Piattaforma multi-sided MarTech per l\u2019enogastronomia delle Marche:
                ristoratori e hotel, community di votanti e Community Chef, stampa e
                opinion leader, organizzatori di eventi e territorio.
              </p>
            </div>
            <nav>
              <Link href="/#ricette">Ricette in gara</Link>
              <Link href="/#ingredienti">Ingredienti nel tempo</Link>
              <Link href="/#classifica">Classifica</Link>
              <Link href="/#esperienze">Esperienze turistiche</Link>
              <Link href="/stampa">Stampa &amp; Pro</Link>
              <Link href="/dashboard">Dashboard strutture</Link>
              <Link href="/lab">Lab &amp; Ricerca</Link>
              <Link href="/profilo">Profilo e voucher</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
