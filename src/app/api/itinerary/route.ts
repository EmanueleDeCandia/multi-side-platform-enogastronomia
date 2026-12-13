import { db } from '@/lib/store';
import { authUser, json } from '@/lib/api';
import { EXPERIENCE_CATEGORY_LABELS, buildItinerary, hasPrizeDiscount } from '@/lib/service';

export async function GET(req: Request) {
  const user = authUser(req);
  const state = db();
  const itinerary = buildItinerary(state, user?.id);
  // Itinerario generato dinamicamente dalle ricette votate (§7, categoria 4)
  return json({
    ok: true,
    itinerary,
    categories: EXPERIENCE_CATEGORY_LABELS,
    prizeDiscount: user ? hasPrizeDiscount(user) : false,
  });
}
