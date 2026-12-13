import { db } from '@/lib/store';
import { json } from '@/lib/api';

export async function GET() {
  const state = db();
  return json({ ok: true, venues: state.venues });
}
