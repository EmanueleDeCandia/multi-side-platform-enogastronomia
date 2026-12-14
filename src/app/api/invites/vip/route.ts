import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { createVipInvite } from '@/lib/service';
import { canOperateVenue, isAdmin, maskEmail } from '@/lib/authz';

/**
 * Inviti nominativi: contengono l'email dell'invitato, quindi non sono pubblici.
 * L'admin vede tutto; una struttura vede solo i propri inviti, con email mascherata.
 */
export async function GET(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const state = db();
  const url = new URL(req.url);
  const senderId = url.searchParams.get('sender_id');
  const admin = isAdmin(user);
  const mineVenues = new Set(state.venues.filter((v) => canOperateVenue(state, user, v.id)).map((v) => v.id));
  let rows = state.vipInvitations.filter(
    (i) => admin || i.sender_id === user.id || (i.venue_id !== null && mineVenues.has(i.venue_id)),
  );
  if (senderId) rows = rows.filter((i) => i.sender_id === senderId);
  return json({
    ok: true,
    invitations: rows.map((i) => ({
      ...i,
      invitee_email: admin ? i.invitee_email : maskEmail(i.invitee_email),
    })),
  });
}

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.invitee_email || !body?.target_role) return json({ ok: false, error: 'invitee_email e target_role obbligatori' }, 400);
  const state = db();
  if (body.sender_kind === 'venue' && body.venue_id) {
    if (!canOperateVenue(state, user, String(body.venue_id))) {
      return json({ ok: false, error: 'inviti nominativi riservati alla struttura' }, 403);
    }
  }
  const invite = createVipInvite(state, {
    senderId: body.sender_kind === 'venue' && body.venue_id ? body.venue_id : user.id,
    senderKind: body.sender_kind === 'venue' ? 'venue' : 'user',
    inviteeEmail: body.invitee_email,
    inviteeName: body.invitee_name ?? body.invitee_email,
    targetRole: body.target_role,
    venueId: body.venue_id ?? null,
  });
  return json({ ok: true, invite, link: `/stampa/accetta?token=${invite.invite_token}` }, 201);
}
