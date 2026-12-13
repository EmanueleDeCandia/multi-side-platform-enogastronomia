import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { globalStats } from '@/lib/service';

export async function GET() {
  return json({ ok: true, stats: globalStats(db()) });
}
