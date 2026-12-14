import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import {
  campaignExperimentResults,
  canManageCampaign,
  findCampaign,
  startCampaignExperiment,
  updateCampaignExperiment,
  type CampaignExperimentInput,
  type CampaignExperimentPatch,
  type CampaignExperimentMetric,
} from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

/** MF-12: esperimento A/B di una campagna — quadro, avvio, pausa, conclusione. */

type CampaignLookup =
  | { ok: false; response: Response }
  | { ok: true; state: ReturnType<typeof db>; campaign: ReturnType<typeof findCampaign> & object; user: NonNullable<ReturnType<typeof authUser>> };

async function campaignOf(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<CampaignLookup> {
  const user = authUser(req);
  if (!user) return { ok: false, response: json({ ok: false, error: 'registrazione richiesta' }, 401) };
  const { id } = await ctx.params;
  const state = db();
  const campaign = findCampaign(state, id);
  if (!campaign) return { ok: false, response: json({ ok: false, error: 'campagna non trovata' }, 404) };
  if (!canManageCampaign(state, user, campaign)) {
    return {
      ok: false,
      response: json({ ok: false, error: 'esperimento riservato alla campagna o all’organizzazione' }, 403),
    };
  }
  return { ok: true, state, campaign, user };
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const found = await campaignOf(req, ctx);
  if (!found.ok) return found.response;
  const { state, campaign } = found;
  return json({
    ok: true,
    campaign: { id: campaign.id, code: campaign.code, name: campaign.name, venue_id: campaign.venue_id },
    experiment: campaignExperimentResults(state, campaign),
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const found = await campaignOf(req, ctx);
  if (!found.ok) return found.response;
  const { state, campaign, user } = found;
  const limit = rateLimit(`experiment-start:${user.id}:${clientIp(req)}`, 10, 60 * 60 * 1000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = await req.json().catch(() => null);
  const input: CampaignExperimentInput = {
    splitBPct: body?.split_b_pct !== undefined ? Number(body.split_b_pct) : undefined,
    sampleGoal: body?.sample_goal !== undefined ? Number(body.sample_goal) : undefined,
    primaryMetric: body?.primary_metric ? (String(body.primary_metric) as CampaignExperimentMetric) : undefined,
    headlineA: body?.headline_a ? String(body.headline_a) : undefined,
    headlineB: body?.headline_b ? String(body.headline_b) : undefined,
    labelA: body?.label_a ? String(body.label_a) : undefined,
    labelB: body?.label_b ? String(body.label_b) : undefined,
    welcomePctA: body?.welcome_pct_a !== undefined ? Number(body.welcome_pct_a) : undefined,
    welcomePctB: body?.welcome_pct_b !== undefined ? Number(body.welcome_pct_b) : undefined,
  };
  const res = startCampaignExperiment(state, user, campaign.id, input);
  if (!res.ok) return json(res, 400);
  persistSoon(state);
  return json(
    { ok: true, experiment: campaignExperimentResults(state, campaign) },
    201,
  );
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const found = await campaignOf(req, ctx);
  if (!found.ok) return found.response;
  const { state, campaign, user } = found;
  const body = await req.json().catch(() => null);
  if (!body) return json({ ok: false, error: 'corpo della richiesta mancante' }, 400);
  const patch: CampaignExperimentPatch = {
    status:
      body.status === 'running' || body.status === 'paused' || body.status === 'ended' ? body.status : undefined,
    splitBPct: body.split_b_pct !== undefined ? Number(body.split_b_pct) : undefined,
    sampleGoal: body.sample_goal !== undefined ? Number(body.sample_goal) : undefined,
    winner: body.winner === 'A' || body.winner === 'B' ? body.winner : body.winner === null ? null : undefined,
    headlineA: body.headline_a !== undefined ? String(body.headline_a) : undefined,
    headlineB: body.headline_b !== undefined ? String(body.headline_b) : undefined,
    labelB: body.label_b !== undefined ? String(body.label_b) : undefined,
    welcomePctB: body.welcome_pct_b !== undefined ? Number(body.welcome_pct_b) : undefined,
  };
  if (!patch.status && patch.splitBPct === undefined && patch.sampleGoal === undefined && patch.winner === undefined) {
    return json({ ok: false, error: 'nessuna modifica richiesta' }, 400);
  }
  const res = updateCampaignExperiment(state, user, campaign.id, patch);
  if (!res.ok) return json(res, 400);
  persistSoon(state);
  return json({ ok: true, experiment: campaignExperimentResults(state, campaign) });
}
