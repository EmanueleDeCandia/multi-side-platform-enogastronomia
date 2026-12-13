import { db } from '@/lib/store';
import { json } from '@/lib/api';
import { resolveReferralCode } from '@/lib/service';
import { clientIp, rateLimit, tooMany } from '@/lib/ratelimit';

export async function GET(req: Request, ctx: { params: Promise<{ code: string }> }) {
  // MF-11: lookup pubblico protetto da rate limit (anti enumerazione codici).
  const limit = rateLimit(`code-lookup:${clientIp(req)}`, 30, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const { code } = await ctx.params;
  const state = db();
  const result = resolveReferralCode(state, decodeURIComponent(code));
  return json(result, result.valid ? 200 : 404);
}
