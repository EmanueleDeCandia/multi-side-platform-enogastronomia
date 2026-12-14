'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, ensureIdentity, setCurrentUserId } from '@/lib/client';

interface MiniUser {
  id: string;
  name: string;
  role: string;
  status_tier: string | null;
}

interface Access {
  admin: boolean;
  capabilities: { globalMetrics: boolean; venueDashboard: string[] };
}

export default function Header() {
  const [users, setUsers] = useState<MiniUser[]>([]);
  const [current, setCurrent] = useState<string>('');
  const [access, setAccess] = useState<Access | null>(null);

  useEffect(() => {
    (async () => {
      // ensureIdentity rigenera l'utente demo se lo storage è bloccato
      // (iframe in preview) o se l'id salvato non esiste più nel seed.
      const id = await ensureIdentity();
      try {
        const d = await api<{ users: MiniUser[] }>('/api/auth/demo-users');
        setUsers(d.users);
        if (id && d.users.some((u) => u.id === id)) setCurrent(id);
        else if (d.users.length) {
          setCurrent(d.users[0].id);
          setCurrentUserId(d.users[0].id);
        }
        api<{ access: Access }>('/api/auth/me')
          .then((me) => setAccess(me.access))
          .catch(() => setAccess(null));
      } catch {
        setCurrent(id ?? '');
      }
    })();
  }, []);

  const switchUser = (id: string) => {
    setCurrent(id);
    setCurrentUserId(id);
    window.location.reload();
  };

  return (
    <header className="site-header">
      <div className="wrap">
        <Link href="/" className="brand">
          Marche in Tavola
          <small>Concorso Enogastronomico Regionale</small>
        </Link>
        <nav className="main-nav">
          <Link href="/#ricette">Ricette</Link>
          <Link href="/#ingredienti">Ingredienti nel Tempo</Link>
          <Link href="/#classifica">Classifica</Link>
          <Link href="/#esperienze">Esperienze</Link>
          <Link href="/referral">Referral</Link>
          <Link href="/kit">Kit</Link>
          {access?.capabilities.globalMetrics ? <Link href="/marketing">Marketing</Link> : null}
          <Link href="/stampa">Stampa &amp; Pro</Link>
          {access && (access.capabilities.venueDashboard.length > 0 || access.admin) ? (
            <Link href="/dashboard">Dashboard Strutture</Link>
          ) : null}
          <Link href="/lab">Lab</Link>
          <Link href="/profilo">Profilo</Link>
        </nav>
        <div className="user-switch">
          <label htmlFor="user-switch" style={{ fontSize: 11, fontWeight: 900, textTransform: 'uppercase' }}>
            Utente demo
          </label>
          <select id="user-switch" value={current} onChange={(e) => switchUser(e.target.value)}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} — {u.role}
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  );
}
