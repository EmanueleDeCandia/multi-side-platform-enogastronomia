import { db, persistSoon } from '@/lib/store';
import { deviceId, json } from '@/lib/api';
import { findCampaign, recordCampaignExperimentExposure } from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

/**
 * MF-12: assegnazione pubblica della variante A/B sulla landing della campagna.
 * Chiave = device id (header o corpo): nessuna email, nessun dato personale,
 * esposizione registrata una sola volta per visitatore.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const limit = rateLimit(`experiment-assign:${clientIp(req)}`, 60, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const state = db();
  const campaign = findCampaign(state, id);
  if (!campaign) return json({ ok: false, error: 'campagna non trovata' }, 404);
  const key = String(body?.device_id ?? deviceId(req));
  const res = recordCampaignExperimentExposure(state, campaign, key);
  if (!res.ok) return json({ ok: true, experiment: null, reason: res.reason });
  persistSoon(state);
  return json({
    ok: true,
    campaign: { id: campaign.id, code: campaign.code, name: campaign.name },
    experiment: {
      experiment_id: res.experiment_id,
      variant: res.variant,
      label: res.label,
      headline: res.headline,
      welcome_pct: res.welcome_pct,
      split_b_pct: res.split_b_pct,
      primary_metric: res.primary_metric,
      repeated: res.repeated,
    },
  });
}
