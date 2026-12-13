'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, getCurrentUserId, setCurrentUserId } from '@/lib/client';

interface MiniUser {
  id: string;
  name: string;
  role: string;
  status_tier: string | null;
}

export default function Header() {
  const [users, setUsers] = useState<MiniUser[]>([]);
  const [current, setCurrent] = useState<string>('');

  useEffect(() => {
    api<{ users: MiniUser[] }>('/api/auth/users')
      .then((d) => {
        setUsers(d.users);
        const cur = getCurrentUserId();
        if (cur && d.users.some((u) => u.id === cur)) setCurrent(cur);
        else if (d.users.length) {
          const def = d.users.find((u) => u.id === 'u_votante') ?? d.users[0];
          setCurrent(def.id);
          setCurrentUserId(def.id);
        }
      })
      .catch(() => {});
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
          <Link href="/stampa">Stampa &amp; Pro</Link>
          <Link href="/dashboard">Dashboard Strutture</Link>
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
