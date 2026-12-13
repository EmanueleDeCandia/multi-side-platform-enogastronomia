import { db, DB_PATH } from '@/lib/store';
import { SCHEMA_VERSION } from '@/lib/seed';
import { json } from '@/lib/api';

export const dynamic = 'force-dynamic';

/** Health check operativo: nessun dato personale, solo stato d'insieme. */
export async function GET() {
  try {
    const state = db();
    const configured = Boolean(process.env.PLATFORM_SECRET);
    return json({
      ok: true,
      storage: { driver: 'json-file', path: DB_PATH, schema_version: state.schema_version },
      schema_version_expected: SCHEMA_VERSION,
      secret: {
        // true = PLATFORM_SECRET impostata; false = in uso il segreto demo
        configured,
        using_demo_secret: !configured,
      },
      counts: {
        users: state.users.length,
        venues: state.venues.length,
        recipes: state.recipes.length,
        ugc: state.ugcVariations.length,
        bookings: state.experienceBookings.length,
        accreditations: state.accreditations.length,
        vouchers: state.vouchers.length,
      },
    });
  } catch (e) {
    return json({ ok: false, error: (e as Error).message }, 503);
  }
}
