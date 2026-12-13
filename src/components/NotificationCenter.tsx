'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';

interface NotificationRow {
  id: string;
  kind: string;
  kind_label: string;
  category: string;
  category_label: string;
  subject: string;
  body: string;
  status: 'queued' | 'sent' | 'suppressed';
  created_at: string;
  sent_at: string | null;
  read_at: string | null;
}

interface Settings {
  email_enabled: boolean;
  categories: Record<string, boolean>;
}

interface Payload {
  notifications: NotificationRow[];
  settings: Settings;
  summary: {
    total: number;
    queued: number;
    sent: number;
    suppressed: number;
    unread: number;
  };
}

const CATEGORIES: Array<{ key: string; label: string }> = [
  { key: 'referral', label: 'Referral e inviti' },
  { key: 'rewards', label: 'Premi e voucher' },
  { key: 'bookings', label: 'Prenotazioni' },
  { key: 'campaigns', label: 'Campagne' },
];

const STATUS_LABEL: Record<string, string> = {
  queued: 'In coda',
  sent: 'Inviata',
  suppressed: 'Non inviata (opt-out)',
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export default function NotificationCenter() {
  const [data, setData] = useState<Payload | null>(null);
  const [filter, setFilter] = useState('all');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(
    (category = 'all') => {
      const query = category === 'all' ? '' : `?category=${encodeURIComponent(category)}`;
      api<Payload>(`/api/notifications${query}`)
        .then(setData)
        .catch((e: Error) => setErr(e.message));
    },
    [],
  );

  useEffect(() => {
    load(filter);
  }, [filter, load]);

  const update = async (patch: { email_enabled?: boolean; categories?: Record<string, boolean> }) => {
    setErr('');
    try {
      await api('/api/notifications/settings', { method: 'PATCH', body: JSON.stringify(patch) });
      setMsg('Preferenze aggiornate');
      load(filter);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const dispatch = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const d = await api<{ sent: number; pending: number }>('/api/notifications/dispatch', { method: 'POST' });
      setMsg(d.sent === 0 ? 'Nessuna comunicazione in coda per te.' : `${d.sent} comunicazioni inviate.`);
      load(filter);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const markRead = async () => {
    try {
      await api('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
      load(filter);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (err && !data) return <div className="notice err">{err}</div>;
  if (!data) return <div className="t-meta">Carico le comunicazioni…</div>;

  const rows = data.notifications;

  return (
    <div>
      <div className="kv" style={{ marginBottom: 12 }}>
        <div><b>{data.summary.total}</b><span>Comunicazioni</span></div>
        <div><b>{data.summary.unread}</b><span>Da leggere</span></div>
        <div><b>{data.summary.queued}</b><span>In coda di invio</span></div>
        <div><b>{data.summary.suppressed}</b><span>Bloccate da opt-out</span></div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button className={`btn small ${filter === 'all' ? 'primary' : ''}`} onClick={() => setFilter('all')}>
          Tutte
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            className={`btn small ${filter === c.key ? 'primary' : ''}`}
            onClick={() => setFilter(c.key)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="empty">Nessuna comunicazione in questa categoria.</div>
      ) : (
        <div>
          {rows.map((n) => (
            <div
              key={n.id}
              className="panel"
              style={{ marginBottom: 8, borderWidth: n.read_at ? 2 : 3 }}
            >
              <div className="panel-body" style={{ padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    className="btn small"
                    style={{ textAlign: 'left', flex: 1 }}
                    onClick={() => setOpenId(openId === n.id ? null : n.id)}
                  >
                    <b>{n.subject}</b>
                    <div className="t-meta">
                      {n.category_label} · {n.kind_label} · {fmt(n.created_at)}
                    </div>
                  </button>
                  <span className="mode-tag" style={{ alignSelf: 'center' }}>
                    {STATUS_LABEL[n.status] ?? n.status}
                    {!n.read_at ? ' · nuova' : ''}
                  </span>
                </div>
                {openId === n.id ? (
                  <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5 }}>
                    <p style={{ margin: 0 }}>{n.body}</p>
                    <div className="t-meta" style={{ marginTop: 6 }}>
                      Destinatario: il tuo indirizzo email{n.sent_at ? ` · consegnata il ${fmt(n.sent_at)}` : ''}.
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <button className="btn small" disabled={busy || data.summary.queued === 0} onClick={dispatch}>
          {busy ? 'Invio…' : `Invia in coda (${data.summary.queued})`}
        </button>
        <button className="btn small" disabled={data.summary.unread === 0} onClick={markRead}>
          Segna tutte come lette
        </button>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h3>Preferenze email</h3></div>
        <div className="panel-body">
          <label htmlFor="email-enabled" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
            <input
              id="email-enabled"
              type="checkbox"
              checked={data.settings.email_enabled}
              onChange={(e) => update({ email_enabled: e.target.checked })}
            />
            Ricevi comunicazioni via email
          </label>
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {CATEGORIES.map((c) => (
              <label
                key={c.key}
                htmlFor={`cat-${c.key}`}
                style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}
              >
                <input
                  id={`cat-${c.key}`}
                  type="checkbox"
                  disabled={!data.settings.email_enabled}
                  checked={Boolean(data.settings.categories[c.key])}
                  onChange={(e) => update({ categories: { [c.key]: e.target.checked } })}
                />
                {c.label}
              </label>
            ))}
          </div>
          <p className="t-meta" style={{ marginTop: 10 }}>
            Le comunicazioni bloccate restano a registro come “non inviate”: puoi riattivare la
            categoria in qualsiasi momento, ma non riceverai quelle già saltate.
          </p>
        </div>
      </div>

      {msg ? <div className="notice ok" style={{ marginTop: 12 }}>{msg}</div> : null}
      {err ? <div className="notice err" style={{ marginTop: 12 }}>{err}</div> : null}
    </div>
  );
}
