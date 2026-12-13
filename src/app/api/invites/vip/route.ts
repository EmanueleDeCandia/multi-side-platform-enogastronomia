import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { createVipInvite } from '@/lib/service';

export async function GET(req: Request) {
  const state = db();
  const url = new URL(req.url);
  const senderId = url.searchParams.get('sender_id');
  let rows = state.vipInvitations;
  if (senderId) rows = rows.filter((i) => i.sender_id === senderId);
  return json({ ok: true, invitations: rows });
}

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.invitee_email || !body?.target_role) return json({ ok: false, error: 'invitee_email e target_role obbligatori' }, 400);
  const invite = createVipInvite(db(), {
    senderId: body.sender_kind === 'venue' && body.venue_id ? body.venue_id : user.id,
    senderKind: body.sender_kind === 'venue' ? 'venue' : 'user',
    inviteeEmail: body.invitee_email,
    inviteeName: body.invitee_name ?? body.invitee_email,
    targetRole: body.target_role,
    venueId: body.venue_id ?? null,
  });
  return json({ ok: true, invite, link: `/stampa/accetta?token=${invite.invite_token}` }, 201);
}
