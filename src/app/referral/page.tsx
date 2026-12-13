'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/client';
import ClaimPanel from '@/components/ClaimPanel';
import QrCode from '@/components/QrCode';
import { TIER_LABELS } from '@/lib/labels';
import type { Tier } from '@/lib/types';

interface TreeNode {
  edgeId: string;
  user_id: string;
  name: string;
  role: string;
  depth: 1 | 2;
  status: 'pending' | 'validated';
  invited_role: string | null;
  impact_weight: number;
  created_at: string;
  validated_at: string | null;
  validation_source: 'vote' | 'ugc' | 'vip_invite' | null;
  children: TreeNode[];
}

interface EdgeRow {
  id: string;
  referrer_id: string;
  referred_id: string;
  depth_level: number;
  status: string;
  impact_weight: number;
  token: string;
  created_at: string;
  validated_at: string | null;
  validation_source: string | null;
  referred: { name: string; role: string } | null;
  referrer: { name: string; role: string } | null;
}

interface GraphData {
  user: { name: string; role: string; status_tier: Tier | null; xp_points: number; referral_code: string };
  stats: { directValidated: number; depth2Validated: number; vipInNetwork: boolean; totalValidated: number };
  kpis: { invitesSent: number; invitesValidated: number; invitesPending: number; conversionRate: number; impactWeight: number; depth2Validated: number; xpFromReferral: number };
  progress: Array<{ tier: Tier; label: string; current: number; target: number; unit: string; unlocked: boolean; hint: string }>;
  hasVote: boolean;
  upline: { referrer: { name: string; role: string; status_tier: Tier | null } | null; edge: EdgeRow } | null;
  tree: TreeNode[];
  edges: EdgeRow[];
  vouchers: Array<{ id: string; reward_type: string; status: string; expires_at: string | null }>;
  attribution: { bookings: number; revenue: number; convertedInvites: number; conversionRate: number };
  claims: Array<{
    edge_id: string;
    referred_name: string;
    status: 'pending' | 'validated';
    confirmed: boolean;
    has_activity: boolean;
    created_at: string;
  }>;
  badges: Array<{ id: string; label: string; code: string; type: string; verification_hash: string }>;
  referralCode: string;
  referralLink: string;
  inviteLink: string;
}

interface LeaderRow {
  user_id: string;
  name: string;
  role: string;
  status_tier: Tier | null;
  referral_code: string;
  directValidated: number;
  depth2Validated: number;
  impactScore: number;
  vipInNetwork: boolean;
}

const SOURCE_LABEL: Record<string, string> = {
  vote: 'voto validato',
  ugc: 'variante UGC',
  vip_invite: 'invito VIP accettato',
};

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function ReferralPage() {
  const [data, setData] = useState<GraphData | null>(null);
  const [board, setBoard] = useState<LeaderRow[]>([]);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const reload = () => {
    api<GraphData>('/api/referral/me')
      .then(setData)
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    reload();
    api<{ leaderboard: LeaderRow[] }>('/api/referral/leaderboard?limit=8')
      .then((d) => setBoard(d.leaderboard))
      .catch(() => {});
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const absoluteLink = data ? `${origin}${data.referralLink}` : '';
  const absoluteInvite = data ? `${origin}${data.inviteLink}` : '';
  const shareText = data ? `Sto votando le ricette delle Marche su Marche in Tavola. Entra dal mio link: ${absoluteInvite}` : '';

  const totals = useMemo(() => {
    if (!data) return { pending: 0, validated: 0 };
    return {
      pending: data.tree.filter((n) => n.status === 'pending').length,
      validated: data.tree.filter((n) => n.status === 'validated').length,
    };
  }, [data]);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  if (error) {
    return (
      <section className="section">
        <div className="wrap">
          <div className="notice err">{error}</div>
          <p style={{ fontWeight: 700 }}>
            Il link referral personale si attiva dopo la registrazione.{' '}
            <Link href="/iscriviti" className="btn small primary">Registrati ora</Link>
          </p>
        </div>
      </section>
    );
  }
  if (!data) {
    return (
      <section className="section">
        <div className="wrap">Caricamento del tuo grafo referral…</div>
      </section>
    );
  }

  return (
    <>
      <section className="referral-hero">
        <div className="wrap">
          <span className="hero-kicker">Referral marketing · tracciabilità multi-livello</span>
          <h1>La tua rete</h1>
          <p className="hero-sub">
            Ogni invito è tracciato con token firmato: vedi chi hai invitato, chi ha
            validato (con voto o variante UGC), l&apos;impatto a cascata di 2° livello e
            cosa manca per i prossimi premi.
          </p>
          <div className="referral-badges">
            <span className="mode-tag" style={{ background: '#fff' }}>Codice: {data.referralCode}</span>
            <span className="mode-tag" style={{ background: 'var(--yellow)' }}>
              {data.user.status_tier ? TIER_LABELS[data.user.status_tier] : 'Nessuno status'}
            </span>
            <span className="mode-tag" style={{ background: 'var(--cyan)' }}>{data.user.xp_points} XP</span>
            {data.stats.vipInNetwork ? <span className="mode-tag" style={{ background: 'var(--green)' }}>VIP/Chef in rete</span> : null}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap two-col">
          <div>
            {/* Link e condivisione */}
            <div className="panel">
              <div className="panel-head"><h3>Il tuo link di invito</h3></div>
              <div className="panel-body">
                <div className="referral-link-box">
                  <input readOnly value={absoluteLink} aria-label="Link referral personale" />
                  <button className="btn small yellow" onClick={() => copy(absoluteLink)}>
                    {copied ? 'Copiato' : 'Copia'}
                  </button>
                </div>
                <div className="share-row">
                  <a className="btn small" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">WhatsApp</a>
                  <a className="btn small" href={`https://t.me/share/url?url=${encodeURIComponent(absoluteInvite)}&text=${encodeURIComponent('Marche in Tavola')}`} target="_blank" rel="noreferrer">Telegram</a>
                  <a className="btn small" href={`mailto:?subject=${encodeURIComponent('Ti invito a votare le ricette delle Marche')}&body=${encodeURIComponent(shareText)}`}>Email</a>
                  <Link className="btn small" href={data.inviteLink}>Anteprima invito</Link>
                  <Link className="btn small primary" href="/kit">Apri il kit ambassador</Link>
                </div>
                <div style={{ display: 'flex', gap: 18, alignItems: 'center', marginTop: 18, flexWrap: 'wrap' }}>
                  <QrCode value={absoluteLink} size={120} label="QR del tuo invito" />
                  <p style={{ fontSize: 12, fontWeight: 700, maxWidth: 320, lineHeight: 1.5, margin: 0 }}>
                    Ogni registrazione con questo codice genera un referral token firmato
                    HMAC. L&apos;invito resta <b>pending</b> finché l&apos;amico non vota o
                    pubblica una variante: solo allora diventa <b>validated</b> e conta per i premi.
                  </p>
                </div>
              </div>
            </div>

            {/* Scaletta tier */}
            <div className="panel">
              <div className="panel-head"><h3>Avanzamento premi</h3></div>
              <div className="panel-body">
                {data.progress.map((p) => {
                  const pct = Math.min(100, (p.current / p.target) * 100);
                  return (
                    <div className="progress-row" key={p.tier}>
                      <div className="pr-label">
                        <span>{p.label} — {p.hint}</span>
                        <span>{p.unlocked ? 'Sbloccato' : `${p.current}/${p.target} ${p.unit}`}</span>
                      </div>
                      <div className="progress-track">
                        <div
                          className={p.unlocked ? '' : p.tier === 'taste_ambassador' ? 'blue' : p.tier === 'territory_patron' ? 'purple' : ''}
                          style={{ width: `${p.unlocked ? 100 : pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Attribuzione: claim, conversione e fatturato (MF-02 / MF-04) */}
            <div className="panel">
              <div className="panel-head"><h3>Attribuzione e conversioni</h3></div>
              <div className="panel-body">
                <div className="kpi-grid" style={{ marginBottom: 12 }}>
                  <div className="kv-box"><b>{data.attribution.bookings}</b><span>Prenotazioni attribuite</span></div>
                  <div className="kv-box"><b>€ {data.attribution.revenue}</b><span>Fatturato attribuito</span></div>
                  <div className="kv-box"><b>{data.attribution.convertedInvites}</b><span>Inviti convertiti</span></div>
                  <div className="kv-box"><b>{data.attribution.conversionRate}%</b><span>Conversione inviti</span></div>
                </div>
                <ClaimPanel
                  hasReferrer={Boolean(data.upline)}
                  claims={data.claims ?? []}
                  onChanged={() => reload()}
                />
              </div>
            </div>

            {/* Upline */}
            <div className="panel">
              <div className="panel-head"><h3>Da chi sei stato invitato</h3></div>
              <div className="panel-body">
                {data.upline ? (
                  <div className="upline-card">
                    <div>
                      <div className="u-name">{data.upline.referrer?.name ?? 'Utente'}</div>
                      <div className="u-meta">
                        {data.upline.referrer?.role.replace('_', ' ')} ·{' '}
                        {data.upline.referrer?.status_tier ? TIER_LABELS[data.upline.referrer.status_tier] : 'nessuno status'}
                      </div>
                    </div>
                    <div className="u-status">
                      <span className={`status-pill ${data.upline.edge.status === 'validated' ? 'ok' : 'pending'}`}>
                        {data.upline.edge.status === 'validated' ? 'validato' : 'in attesa'}
                      </span>
                      <small>
                        invito del {fmtDate(data.upline.edge.created_at)}
                        {data.upline.edge.validated_at ? ` · validato il ${fmtDate(data.upline.edge.validated_at)}` : ''}
                      </small>
                    </div>
                  </div>
                ) : (
                  <div className="empty">
                    Nessun referrer: sei entrato in modo spontaneo. Il tuo link è già attivo.
                  </div>
                )}
              </div>
            </div>

            {/* Albero */}
            <div className="panel">
              <div className="panel-head">
                <h3>Albero degli invitati</h3>
                <span style={{ marginLeft: 'auto', fontWeight: 900 }}>
                  {totals.validated} validati · {totals.pending} in attesa
                </span>
              </div>
              <div className="panel-body">
                {data.tree.length === 0 ? (
                  <div className="empty">Non hai ancora invitato nessuno: condividi il link qui sopra</div>
                ) : (
                  <div className="tree">
                    {data.tree.map((node) => (
                      <div className="tree-node" key={node.edgeId}>
                        <div className="tree-level1">
                          <span className={`depth-tag ${node.depth === 1 ? 'l1' : 'l2'}`}>L1</span>
                          <div style={{ flex: 1, minWidth: 160 }}>
                            <b>{node.name}</b>
                            <div className="t-meta">
                              {node.role.replace('_', ' ')}
                              {node.invited_role ? ` · invitato come ${node.invited_role.replace('_', ' ')}` : ''}
                            </div>
                          </div>
                          <span className={`status-pill ${node.status === 'validated' ? 'ok' : 'pending'}`}>
                            {node.status === 'validated' ? 'validato' : 'in attesa'}
                          </span>
                          <span className="t-meta">
                            {node.status === 'validated'
                              ? `${SOURCE_LABEL[node.validation_source ?? ''] ?? 'attività'} · ${fmtDate(node.validated_at)}`
                              : `invitato il ${fmtDate(node.created_at)}`}
                          </span>
                          <Link className="btn small" href={`/verifica-rete/${node.user_id}`} style={{ display: 'none' }}>
                            dettaglio
                          </Link>
                        </div>
                        {node.children.length > 0 ? (
                          <div className="tree-children">
                            {node.children.map((child) => (
                              <div className="child-card" key={child.edgeId}>
                                <span className="depth-tag l2">L2</span>
                                <b>{child.name}</b>
                                <div className="t-meta">
                                  {child.role.replace('_', ' ')} ·{' '}
                                  {child.status === 'validated'
                                    ? `validato (${SOURCE_LABEL[child.validation_source ?? ''] ?? 'attività'})`
                                    : 'in attesa'}
                                </div>
                                <div className="t-meta">invitato il {fmtDate(child.created_at)}</div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Audit trail */}
            <div className="panel">
              <div className="panel-head"><h3>Audit trail degli inviti</h3></div>
              <div className="panel-body">
                {data.edges.length === 0 ? (
                  <div className="empty">Nessun evento registrato</div>
                ) : (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Invitante → invitato</th>
                        <th>Liv.</th>
                        <th>Stato</th>
                        <th>Validato da</th>
                        <th>Data</th>
                        <th>Token</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.edges.map((e) => (
                        <tr key={e.id}>
                          <td>{e.referrer?.name ?? e.referrer_id} → {e.referred?.name ?? e.referred_id}</td>
                          <td>{e.depth_level}°</td>
                          <td>{e.status}</td>
                          <td>{e.validation_source ? SOURCE_LABEL[e.validation_source] ?? e.validation_source : '—'}</td>
                          <td>{fmtDate(e.validated_at ?? e.created_at)}</td>
                          <td className="mono">{e.token.slice(0, 22)}…</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>

          <div>
            <div className="panel">
              <div className="panel-head"><h3>KPI del tuo referral</h3></div>
              <div className="panel-body">
                <div className="kv">
                  <div className="kv-box"><b>{data.kpis.invitesSent}</b><span>Inviti inviati</span></div>
                  <div className="kv-box"><b>{data.kpis.invitesValidated}</b><span>Validati</span></div>
                  <div className="kv-box"><b>{data.kpis.invitesPending}</b><span>In attesa</span></div>
                  <div className="kv-box"><b>{Math.round(data.kpis.conversionRate * 100)}%</b><span>Conversione</span></div>
                  <div className="kv-box"><b>{data.kpis.impactWeight}</b><span>Impatto rete</span></div>
                  <div className="kv-box"><b>{data.kpis.depth2Validated}</b><span>2° livello</span></div>
                </div>
                <p style={{ fontSize: 12, fontWeight: 700, marginTop: 12, lineHeight: 1.5 }}>
                  Impatto = somma dei pesi: 1 per ogni invito diretto validato, 0,5 per
                  ogni propagazione di 2° livello.
                </p>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Hall of Fame regionale</h3></div>
              <div className="panel-body">
                {board.map((row, i) => (
                  <div className="hall-row" key={row.user_id}>
                    <span className={`pos ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
                    <div style={{ flex: 1, minWidth: 140 }}>
                      <b>{row.name}</b>
                      <div className="t-meta">
                        {row.status_tier ? TIER_LABELS[row.status_tier] : row.role.replace('_', ' ')}
                        {row.vipInNetwork ? ' · VIP in rete' : ''}
                      </div>
                    </div>
                    <div className="hall-stats">
                      <b>{row.directValidated}</b>
                      <span>diretti</span>
                    </div>
                    <div className="hall-stats">
                      <b>{row.depth2Validated}</b>
                      <span>2° liv.</span>
                    </div>
                    <div className="hall-score">{row.impactScore}</div>
                  </div>
                ))}
                {board.length === 0 ? <div className="empty">Nessun ambasciatore ancora</div> : null}
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Certificati verificabili</h3></div>
              <div className="panel-body">
                {data.badges.length === 0 ? (
                  <div className="empty">Vota per sbloccare il primo badge certificato</div>
                ) : (
                  data.badges.map((b) => (
                    <div className="cert-row" key={b.id}>
                      <div style={{ flex: 1, minWidth: 150 }}>
                        <b>{b.label}</b>
                        <div className="t-meta">{b.type}</div>
                      </div>
                      <Link className="btn small" href={`/verifica/${encodeURIComponent(b.verification_hash)}`}>
                        Verifica
                      </Link>
                    </div>
                  ))
                )}
                <p style={{ fontSize: 12, fontWeight: 700, marginTop: 12 }}>
                  Ogni certificato ha un ID pubblico verificabile: chiunque può controllarne
                  autenticità, titolare e impatto della rete.
                </p>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head"><h3>Voucher disponibili</h3></div>
              <div className="panel-body">
                {data.vouchers.length === 0 ? (
                  <div className="empty">Raggiungi 5 amici validati per lo sconto 20%</div>
                ) : (
                  data.vouchers.map((v) => (
                    <div key={v.id} className="cert-row">
                      <b>{v.reward_type === 'discount_20_percent' ? 'Sconto 20%' : 'Pernottamento gratuito'}</b>
                      <span className="status-pill ok">{v.status}</span>
                    </div>
                  ))
                )}
                <Link className="btn small primary" href="/profilo" style={{ marginTop: 12 }}>
                  Apri portafoglio voucher
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
