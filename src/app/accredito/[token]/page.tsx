import Link from 'next/link';
import { db } from '@/lib/store';
import { ACCREDITATION_LABELS, findAccreditationByToken } from '@/lib/service';
import ConfirmAccreditation from '@/components/ConfirmAccreditation';
import QrCode from '@/components/QrCode';

export const dynamic = 'force-dynamic';

const ROLE_LABEL: Record<string, string> = {
  community_chef: 'Community Chef',
  opinion_leader: 'Opinion Leader',
  pro_chef: 'Chef professionista',
  press_critic: 'Critica enogastronomica',
  restaurateur: 'Ristoratore',
  hotel_partner: 'Hotel partner',
  admin: 'Staff piattaforma',
  user: 'Voce della community',
};

export default async function AccreditationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const decoded = decodeURIComponent(token);
  const state = db();
  const acc = findAccreditationByToken(state, decoded);

  if (!acc) {
    return (
      <section className="section">
        <div className="wrap" style={{ maxWidth: 700 }}>
          <div className="section-head">
            <span className="tag">Accredito evento</span>
            <h2>QR non valido</h2>
          </div>
          <div className="notice err">
            Il codice non è stato emesso dalla piattaforma o è stato manomesso. Gli accrediti
            nascono solo da una prenotazione confermata.
          </div>
          <Link className="btn" href="/itinerario">Vedi gli eventi</Link>
        </div>
      </section>
    );
  }

  const venue = acc.experience ? state.venues.find((v) => v.id === acc.experience!.venue_id) ?? null : null;

  return (
    <section className="section">
      <div className="wrap" style={{ maxWidth: 860 }}>
        <div className="section-head">
          <span className="tag">Accredito evento · conferma della presenza</span>
          <h2>{acc.experience?.title ?? 'Evento'}</h2>
        </div>

        <div className="cert-verified">
          <div>
            <div className="cv-kicker">Accreditato</div>
            <div className="cv-name">{acc.holder?.name ?? acc.user_id}</div>
            <div className="t-meta">
              {ROLE_LABEL[acc.holder?.role ?? 'user'] ?? acc.holder?.role} · {ACCREDITATION_LABELS[acc.type]}
            </div>
          </div>
          <div className="cv-stamp">
            {acc.status === 'checked_in' ? 'CHECK-IN OK' : acc.status === 'confirmed' ? 'CONFERMATO' : 'DA CONFERMARE'}
          </div>
        </div>

        <div className="two-col">
          <div className="panel">
            <div className="panel-head"><h3>Dettagli dell’accredito</h3></div>
            <div className="panel-body">
              <table className="table">
                <tbody>
                  <tr><th>Evento</th><td>{acc.experience?.title ?? '—'}</td></tr>
                  <tr><th>Struttura</th><td>{venue ? `${venue.name} · ${venue.town}` : 'Circuito regionale'}</td></tr>
                  <tr><th>Tipo di accredito</th><td>{ACCREDITATION_LABELS[acc.type]}</td></tr>
                  <tr><th>Prezzo</th><td>€ {acc.price_eur}{acc.discount_eur > 0 ? ` − sconto premio 20% € ${acc.discount_eur}` : ''}</td></tr>
                  <tr><th>Importo dovuto</th><td><b>€ {acc.amount_eur}</b> {acc.payment_status === 'paid' ? '(pagato)' : '(da saldare alla presenza)'}</td></tr>
                  <tr><th>Modalità</th><td>{acc.payment_method === 'online' ? 'pagamento online in prenotazione' : 'pagamento alla presenza dal QR'}</td></tr>
                  <tr><th>Stato</th><td><b>{acc.status === 'issued' ? 'emesso, presenza da confermare' : acc.status === 'confirmed' ? 'presenza confermata' : 'check-in effettuato'}</b></td></tr>
                  <tr><th>Emesso il</th><td>{new Date(acc.created_at).toLocaleString('it-IT')}</td></tr>
                  <tr><th>Confermato il</th><td>{acc.confirmed_at ? new Date(acc.confirmed_at).toLocaleString('it-IT') : '—'}</td></tr>
                  <tr><th>ID accredito</th><td className="mono">{acc.id}</td></tr>
                </tbody>
              </table>

              <div style={{ marginTop: 14 }}>
                <ConfirmAccreditation
                  token={decoded}
                  status={acc.status}
                  alreadyConfirmed={acc.status !== 'issued'}
                  paymentStatus={acc.payment_status}
                  amount={acc.amount_eur}
                  paymentMethod={acc.payment_method}
                />
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head"><h3>QR community</h3></div>
            <div className="panel-body" style={{ textAlign: 'center' }}>
              <QrCode value={`/accredito/${encodeURIComponent(decoded)}`} size={160} label="Mostra all’ingresso" />
              <p style={{ fontSize: 12, fontWeight: 700, marginTop: 10 }}>
                È lo stesso QR che hai ricevuto con la prenotazione: apre questa pagina di
                conferma e, all’ingresso, vale come accredito nominale.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
