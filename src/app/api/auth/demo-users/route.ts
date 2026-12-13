import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { demoUsers } from '@/lib/service';

/**
 * Selettore identità della DEMO: espone solo id, nome, ruolo e status (nessuna
 * email). In produzione va disattivato (DEMO_MODE=0) insieme all'header X-User-Id.
 */
export async function GET() {
  if (process.env.DEMO_MODE === '0') {
    return json({ ok: false, error: 'demo disattivata' }, 404);
  }
  return json({ ok: true, users: demoUsers(db()) });
}
