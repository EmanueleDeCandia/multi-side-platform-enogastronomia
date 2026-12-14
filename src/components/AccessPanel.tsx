'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

export interface AccountAccess {
  admin: boolean;
  role: string;
  venues: Array<{ id: string; name: string; role: 'owner' | 'manager' | 'staff' }>;
  capabilities: {
    globalMetrics: boolean;
    campaigns: string[];
    venueDashboard: string[];
    onsiteOperations: string[];
  };
}

interface Overview {
  users: number;
  voters: number;
  venues: number;
  recipes: number;
  votes: number;
  campaigns: number;
  activeCampaigns: number;
  bookings: number;
  gmv: number;
  notificationsQueued: number;
  pendingClaims: number;
}

const ROLE_LABEL: Record<string, string> = {
  user: 'Partecipante',
  community_chef: 'Community Chef',
  opinion_leader: 'Opinion leader',
  pro_chef: 'Chef professionista',
  press_critic: 'Stampa e critica',
  restaurateur: 'Ristoratore',
  hotel_partner: 'Hotel partner',
  admin: 'Organizzazione',
};

const MEMBER_LABEL: Record<string, string> = {
  owner: 'proprietario',
  manager: 'manager',
  staff: 'staff di sala',
};

export default function AccessPanel({ access }: { access: AccountAccess }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!access.admin) return;
    api<{ overview: Overview }>('/api/admin/overview')
      .then((d) => setOverview(d.overview))
      .catch((e: Error) => setError(e.message));
  }, [access.admin]);

  return (
    <div className="panel">
      <div className="panel-head"><h3>Accesso e permessi</h3></div>
      <div className="panel-body">
        <p style={{ fontSize: 12, fontWeight: 700, marginTop: 0 }}>
          Ruolo account: <b>{ROLE_LABEL[access.role] ?? access.role}</b>
          {access.admin ? ' — accesso a tutta la piattaforma' : ' — accesso ai soli dati del tuo account'}.
        </p>

        {access.venues.length > 0 ? (
          <div style={{ marginBottom: 10 }}>
            <div className="t-meta" style={{ marginBottom: 4 }}>Strutture collegate</div>
            {access.venues.map((v) => (
              <div key={v.id} className="t-meta" style={{ fontWeight: 700 }}>
                {v.name} · {MEMBER_LABEL[v.role] ?? v.role}
              </div>
            ))}
          </div>
        ) : (
          <div className="t-meta" style={{ marginBottom: 10 }}>
            Nessuna struttura collegata: l’account è un profilo partecipante.
          </div>
        )}

        {access.admin ? (
          <>
            {overview ? (
              <div className="kv" style={{ marginBottom: 10 }}>
                <div><b>{overview.users}</b><span>Account</span></div>
                <div><b>{overview.venues}</b><span>Strutture</span></div>
                <div><b>{overview.campaigns}</b><span>Campagne</span></div>
                <div><b>{overview.bookings}</b><span>Prenotazioni</span></div>
                <div><b>€ {overview.gmv}</b><span>Valore prenotato</span></div>
                <div><b>{overview.notificationsQueued}</b><span>Email in coda</span></div>
              </div>
            ) : null}
            {error ? <div className="notice err">{error}</div> : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link className="btn small primary" href="/marketing">Dashboard marketing</Link>
              <Link className="btn small" href="/dashboard">Dashboard strutture</Link>
              <Link className="btn small" href="/lab">Lab e ricerca</Link>
            </div>
            <p className="t-meta" style={{ marginTop: 8 }}>
              Questa agenda è visibile solo agli account dell’organizzazione: gli altri profili
              vedono esclusivamente referral, premi, prenotazioni e comunicazioni proprie.
            </p>
          </>
        ) : access.venues.some((v) => v.role !== 'staff') ? (
          <Link className="btn small" href="/dashboard">Apri la dashboard della struttura</Link>
        ) : access.venues.length > 0 ? (
          <p className="t-meta" style={{ margin: 0 }}>
            Accesso di sala: QR del tavolo e attribuzione in presenza dalla dashboard della struttura,
            senza visibilità su analitiche e campagne.
          </p>
        ) : (
          <p className="t-meta" style={{ margin: 0 }}>
            Dal profilo vedi solo referral, premi, prenotazioni e comunicazioni del tuo account.
          </p>
        )}
      </div>
    </div>
  );
}
