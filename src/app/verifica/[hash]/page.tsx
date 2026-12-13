import Link from 'next/link';
import { db } from '@/lib/store';
import { verifyCertificateRecord } from '@/lib/service';
import { TIER_LABELS } from '@/lib/labels';

export const dynamic = 'force-dynamic';

export default async function VerifyPage({ params }: { params: Promise<{ hash: string }> }) {
  const { hash } = await params;
  const token = decodeURIComponent(hash);
  const state = db();
  const result = verifyCertificateRecord(state, token);

  if (!result.valid) {
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: 720 }}>
          <div className="section-head">
            <span className="tag">Verifica pubblica</span>
            <h2>Certificato non valido</h2>
          </div>
          <div className="notice err">{result.reason}</div>
          <p style={{ fontWeight: 600 }}>
            Il certificato può essere manomesso o non appartenere a questo concorso.
            Chiedi al titolare il link ufficiale dalla sua pagina profilo.
          </p>
          <Link className="btn" href="/">Torna alla home</Link>
        </div>
      </section>
    );
  }

  const { badge, holder, stats, upline, issuedCount } = result;

  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 860 }}>
        <div className="section-head">
          <span className="tag">Certificato verificato · ID pubblico</span>
          <h2>{badge.label}</h2>
        </div>

        <div className="cert-verified">
          <div>
            <div className="cv-kicker">Titolare</div>
            <div className="cv-name">{holder?.name ?? badge.user_id}</div>
            <div className="t-meta">
              {holder?.role.replace('_', ' ')} ·{' '}
              {holder?.status_tier ? TIER_LABELS[holder.status_tier] : 'nessuno status'}
              {holder ? ` · codice ${holder.referral_code}` : ''}
            </div>
          </div>
          <div className="cv-stamp">VERIFICATO</div>
        </div>

        <div className="kv" style={{ marginBottom: 24 }}>
          <div className="kv-box"><b>{stats?.directValidated ?? 0}</b><span>Inviti validati</span></div>
          <div className="kv-box"><b>{stats?.depth2Validated ?? 0}</b><span>2° livello</span></div>
          <div className="kv-box"><b>{stats?.vipInNetwork ? 'Sì' : 'No'}</b><span>VIP/Chef in rete</span></div>
          <div className="kv-box"><b>{issuedCount}</b><span>Certificati del titolare</span></div>
        </div>

        <div className="panel">
          <div className="panel-head"><h3>Dati del certificato</h3></div>
          <div className="panel-body">
            <table className="table">
              <tbody>
                <tr><th>Codice</th><td className="mono">{badge.code}</td></tr>
                <tr><th>Tipo</th><td>{badge.type}</td></tr>
                <tr><th>Emesso il</th><td>{new Date(badge.issued_at).toLocaleDateString('it-IT')}</td></tr>
                <tr><th>ID di verifica</th><td className="mono">{badge.id}</td></tr>
                <tr><th>Firma HMAC</th><td className="mono">{token.split('.')[1]}</td></tr>
                <tr>
                  <th>Catena di attribuzione</th>
                  <td>
                    {upline?.referrer
                      ? `Invitato da ${upline.referrer.name} (invito ${upline.edge.status === 'validated' ? 'validato' : 'in attesa'})`
                      : 'Ingresso spontaneo, nessun referrer'}
                  </td>
                </tr>
              </tbody>
            </table>
            <p style={{ fontSize: 12, fontWeight: 700, marginTop: 12 }}>
              La firma HMAC garantisce che il certificato sia stato emesso dalla
              piattaforma e non sia stato alterato. Il registro badge è la fonte
              ufficiale per titolare, codice e data di emissione.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
          <Link className="btn primary" href="/referral">Apri il mio referral hub</Link>
          <Link className="btn" href="/#classifica">Vedi la classifica del concorso</Link>
        </div>
      </div>
    </section>
  );
}
