import { db } from '@/lib/store';
import { json } from '@/lib/api';

export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  const from = Number(url.searchParams.get('from') ?? 1987);
  const to = Number(url.searchParams.get('to') ?? 2025);
  const province = url.searchParams.get('province');
  let rows = state.timelineIngredients.filter((i) => i.periodStart <= to && i.periodEnd >= from);
  if (province) rows = rows.filter((i) => i.province === province);
  return json({ ok: true, from, to, ingredients: rows });
}
