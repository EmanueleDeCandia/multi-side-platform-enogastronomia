import { db } from '@/lib/store';
import { json } from '@/lib/api';

export async function GET() {
  const state = db();
  return json({
    ok: true,
    users: state.users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      status_tier: u.status_tier,
      xp_points: u.xp_points,
      referral_code: u.referral_code,
    })),
  });
}
