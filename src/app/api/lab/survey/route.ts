import { db, persistSoon } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { newId } from '@/lib/domain';

export async function POST(req: Request) {
  const user = authUser(req);
  if (!user) return json({ ok: false, error: 'registrazione richiesta' }, 401);
  const body = await req.json().catch(() => null);
  if (!body?.question || !body?.answer) return json({ ok: false, error: 'question e answer obbligatori' }, 400);
  const state = db();
  const survey = {
    id: newId('sur'),
    user_id: user.id,
    context: (body.context === 'post_booking' ? 'post_booking' : 'post_vote') as 'post_vote' | 'post_booking',
    question: body.question,
    answer: body.answer,
    created_at: new Date().toISOString(),
  };
  state.surveys.push(survey);
  persistSoon(state);
  return json({ ok: true, survey }, 201);
}
