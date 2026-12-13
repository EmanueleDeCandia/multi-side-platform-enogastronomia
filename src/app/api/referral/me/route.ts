import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { usersById } from '@/lib/service';
import { computeReferralStats } from '@/lib/domain';

export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  const stats = computeReferralStats(user.id, state.referralEdges, usersById(state));
  const direct = state.referralEdges
    .filter((e) => e.referrer_id === user.id)
    .map((e) => ({ ...e, referred: state.users.find((u) => u.id === e.referred_id) ?? null }));
  const depth2 = state.referralEdges
    .filter((e) => e.depth_level === 2 && direct.some((d) => d.referred_id === e.referrer_id))
    .map((e) => ({ ...e, referred: state.users.find((u) => u.id === e.referred_id) ?? null }));
  const vouchers = state.vouchers.filter((v) => v.user_id === user.id);
  const badges = state.badges.filter((b) => b.user_id === user.id);
  const hasVote = state.votes.some((v) => v.user_id === user.id);
  return json({
    ok: true,
    user,
    stats,
    hasVote,
    direct,
    depth2,
    vouchers,
    badges,
    referralLink: `/iscriviti?ref=${user.referral_code}`,
    referralCode: user.referral_code,
  });
}
