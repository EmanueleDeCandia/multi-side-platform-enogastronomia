import Link from 'next/link';
import { db } from '@/lib/store';
import { verifyToken } from '@/lib/domain';
import RedeemButton from '@/components/RedeemButton';
import QrCode from '@/components/QrCode';

export const dynamic = 'force-dynamic';

interface Payload {
  kind: string;
  voucher_id?: string;
}

const REWARD_LABEL: Record<string, string> = {
  discount_20_percent: 'Sconto 20%',
  free_overnight_stay: 'Pernottamento gratuito (1 notte x 2)',
};

export default async function VoucherTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const decoded = decodeURIComponent(token);
  const payload = verifyToken<Payload & Record<string, unknown>>(decoded);
  const state = db();
  const voucher = payload?.kind === 'voucher' ? state.vouchers.find((v) => v.id === payload.voucher_id) : undefined;

  if (!payload || payload.kind !== 'voucher' || !voucher) {
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: 700 }}>
          <div className="section-head">
            <span className="tag">Validazione voucher</span>
            <h2>Voucher non valido</h2>
          </div>
          <div className="notice err">
            Il token non è firmato dalla piattaforma o non corrisponde a un voucher emesso.
          </div>
          <Link className="btn" href="/">Torna alla home</Link>
        </div>
      </section>
    );
  }

  const holder = state.users.find((u) => u.id === voucher.user_id) ?? null;
  const venue = voucher.venue_id ? state.venues.find((v) => v.id === voucher.venue_id) : null;
  const redeemed = voucher.status === 'redeemed';

  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 820 }}>
        <div className="section-head">
          <span className="tag">Validazione voucher · struttura aderente</span>
          <h2>{REWARD_LABEL[voucher.reward_type] ?? voucher.reward_type}</h2>
        </div>

        <div className="two-col">
          <div className="panel">
            <div className="panel-head"><h3>Dettagli del premio</h3></div>
            <div className="panel-body">
              <table className="table">
                <tbody>
                  <tr><th>Titolare</th><td>{holder?.name ?? voucher.user_id}</td></tr>
                  <tr><th>Premio</th><td>{REWARD_LABEL[voucher.reward_type]}</td></tr>
                  <tr><th>Validità</th><td>{venue ? `${venue.name} · ${venue.town}` : 'Circuito regionale aderente'}</td></tr>
                  <tr><th>Stato</th><td><b>{redeemed ? 'già riscattato' : 'emesso, utilizzabile'}</b></td></tr>
                  <tr><th>Emesso il</th><td>{new Date(voucher.issued_at).toLocaleDateString('it-IT')}</td></tr>
                  <tr><th>Riscattato il</th><td>{voucher.redeemed_at ? new Date(voucher.redeemed_at).toLocaleDateString('it-IT') : '—'}</td></tr>
                  <tr><th>Scadenza</th><td>{voucher.expires_at ? new Date(voucher.expires_at).toLocaleDateString('it-IT') : 'nessuna'}</td></tr>
                </tbody>
              </table>
              {redeemed ? (
                <div className="notice info" style={{ marginTop: 12 }}>
                  Questo voucher è già stato utilizzato. Il riscatto è atomico e non ripetibile.
                </div>
              ) : (
                <div style={{ marginTop: 14 }}>
                  <RedeemButton token={voucher.qr_token} venueId={voucher.venue_id} />
                  <p style={{ fontSize: 12, fontWeight: 700, marginTop: 10 }}>
                    L&apos;operazione è riservata al personale della struttura, che accede con il
                    proprio account: dopo il riscatto il QR viene invalidato per sempre.
                    Sei il titolare del premio? Mostra questo QR alla cassa.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h3>Codice QR</h3></div>
            <div className="panel-body" style={{ textAlign: 'center' }}>
              <QrCode value={decoded} size={150} label="Token voucher firmato" />
              <p className="mono" style={{ marginTop: 10 }}>{voucher.id}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
