# Stato di implementazione — Marche in Tavola

Verifica puntuale della SKILL `system_instruction_e_agent_skill_piattaforma_concorsi_enogastronomici_marche.md`
eseguita sul codice attuale e aggiornata a ogni ondata di lavoro.

**Stato al 13 dicembre 2026** · commit `b413c03` · branch `arena/9957fc9e-multi-side-platform-enogastron`
· schema dati **10** · **174 test** verdi · typecheck e build di produzione puliti.

Legenda: **I** = implementato e verificato · **P** = parziale (funziona, manca una parte della specifica) · **M** = mancante.

**Sintesi**: 51 requisiti verificati → **42 implementati (82%)**, **9 parziali (18%)**, **0 mancanti**.
Avanzamento ponderato (parziali al 50%): **91%**. Questa percentuale misura la **copertura
della SKILL**, non l'idoneità alla produzione: la revisione tecnica è in
[`REVISIONE_PRODUZIONE.md`](REVISIONE_PRODUZIONE.md) (verdetto: **non idonea al go-live**,
rischi bloccanti su identità, segreto, pagamenti, persistenza e conformità).

| Ondata | Contenuto | Stato |
| --- | --- | --- |
| W0 | codici robusti, claim 14 giorni, prenotazioni attribuite, premio unico, anti-frode di base | ✅ `7ffed93` |
| W1 | presenza con PIN, premio invitato, kit ambassador, dashboard marketing | ✅ `d026a60` |
| W2 / MF-07 | campagne con codice dedicato, budget e cap premi | ✅ `3f0c777` |
| W3 / MF-09 | lifecycle ed email transazionali, centro notifiche | ✅ `1e18232` |
| MF-10 | modello admin/utenti, appartenenze, aree riservate | ✅ `1e77269` |
| MF-12 | A/B testing delle campagne con assegnazione stabile e verdetto statistico | ✅ `b413c03` |

---

## 1. Referral marketing e tracciabilità — perché "non si trovava" e cosa è stato aggiunto

Il motore di dominio c'era (grafo, tier, token, voucher), ma **non aveva una
superficie navigabile**: nessuna voce di menu, nessuna pagina dedicata, nessuna
vista dell'albero degli invitati, nessun uplink ("da chi sono stato invitato") e
nessun certificato realmente verificabile (le hash erano stringhe tronche finte).

### Correzioni applicate

| Gap | Correzione | Dove |
| --- | --- | --- |
| Nessuna voce di navigazione | Voce **Referral** nell'header + CTA in hero e nel post-voto | `src/components/Header.tsx`, `src/app/page.tsx`, `src/components/VotePanel.tsx` |
| Nessuna pagina referral | Hub completo: link, QR, share (WhatsApp/Telegram/email), scaletta premi, KPI, albero, audit trail, Hall of Fame, voucher, certificati | `src/app/referral/page.tsx` |
| Nessun uplink | `upline` con referrer, token, stato e date; card "Da chi sei stato invitato" | `src/lib/domain.ts` (`findUpline`), `src/app/api/referral/me/route.ts` |
| Grafo non ispezionabile | `buildReferralTree` (L1 + propagazione L2) e vista ad albero con stato per nodo | `src/lib/domain.ts`, `/referral` |
| Nessun audit trail | `validated_at` + `validation_source` (`vote`/`ugc`/`vip_invite`) su ogni edge, tabella di audit con token | `src/lib/types.ts`, `markReferralValidated` in `src/lib/service.ts` |
| Nessuna classifica | Hall of Fame ordinata per impatto (10 pt/diretto, 15 pt/2° livello, 25 pt/VIP) | `referralLeaderboard`, `/api/referral/leaderboard` |
| Link referral senza landing/OG | Pagina `/invito/[code]` con OpenGraph dinamico e codice precompilato | `src/app/invito/[code]/page.tsx` |
| Certificati non verificabili | Token HMAC completo nel badge + pagina pubblica `/verifica/[hash]` con firma, titolare, impatto rete | `issueBadge`, `verifyCertificateRecord`, `src/app/verifica/[hash]/page.tsx` |
| KPI referral assenti a livello utente | Inviti inviati/validati/pending, conversione, impatto, 2° livello, XP | `referralKpis` |
| Voucher non legato alla struttura votata | Il bonus 20% viene emesso sulla struttura della ricetta votata (fallback circuito) | `issueVouchers` |
| Seed incoerente | Invitati `pending` senza voti; edge con timestamp e sorgente; certificati firmati | `src/lib/seed.ts` (schema v2, reset automatico del DB) |

### Riserve aperte sulla qualità dell'attribuzione

La verifica funzionale è positiva (edge `pending` → `validated`, 2 livelli, pesi, audit trail),
ma una revisione di prodotto ha rilevato difetti di robustezza e congruenza dei premi:
codice **case-sensitive** e silenzioso, nessun recupero post-iscrizione, prenotazioni **non
attribuite**, doppio sconto 20% (voucher + sconto automatico), riscatto voucher **anonimo**,
premi senza scadenza. Dettaglio, prove e piano: [`PIANO_MARKETING_FEATURE.md`](PIANO_MARKETING_FEATURE.md).
Le voci #23 e #24 restano **I** (il meccanismo esiste e funziona nel caso felice); le
correzioni sono state implementate come MF-01…MF-12 (vedi §4-ter…§4-octies).

### Come provarlo (live preview)

- `/referral` → hub completo (utenti demo: **Luca Moretti**, **Sara Conti**, **Elena Vitale**).
- `/invito/VOTANT` → landing dell'invito con OG.
- `/verifica/<token del badge>` → certificato valido; token manomesso → rifiutato.
- `/profilo` → badge, certificati, ricettario Community Chef, catena di attribuzione.
- Dal menu "Utente demo" cambiare identità per vedere alberi diversi (Elena = 5 diretti + 3 di 2° livello + VIP).

---

## 2. Verifica requisito per requisito

### §2 Ecosistema multi-versante
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 1 | Quattro lati orchestrati (ristruttori/hotel, community, stampa/pro, territorio) | **I** | `/dashboard`, `/referral`, `/stampa`, `/lab`, esperienze in home |

### §3 Motore B2B
| # | Requisito | Stato | Evidenza / nota |
| --- | --- | --- | --- |
| 2 | Composer ricetta + filiera ingredienti (form strutturato B2B) | **I** | Form completo in `/dashboard` (modalità, borgo, storia, righe ingrediente con produttore/certificazione/provincia/quantità, tecniche, allergeni) + `POST /api/recipes` validato con zod e ownership |
| 3 | Modalità Menu Lab | **I** | `mode: menu_lab`, form in `/dashboard`, filtro nell'explorer |
| 4 | Inviti VIP nominativi con attribution | **I** | `/api/invites/vip`, pannello dashboard, token firmato |
| 5 | Degustazione tecnica + valutazione certificata dopo accettazione | **I** | `/api/invites/accept`, `/api/press/booking`, `/api/press/evaluate` |
| 6 | QR on-premise (tavolo/camera) e ingresso nel funnel | **I** | Generazione in dashboard e scheda ricetta, **QR ora contiene un URL** `/t/<token>` con pagina di voto |
| 7 | Sfide di Variazione lanciate dal ristoratore | **I** | Modello `VariationChallenge`, creazione e premiazione in `/dashboard`, banner in scheda ricetta, composer agganciato, adozione fuori-menu con badge "Migliore Variante" |
| 8 | Punteggio composto (voti + UGC + VIP + tecnica) | **I** | `recipeScores`, classifica in home, test dedicati |
| 9 | Vetrina/badge vincitore e posizionamento prioritario | **P** | Leaderboard e visibility score presenti; manca la gestione editoriale della vetrina/newsletter |
| 10 | Media amplification / press coverage | **P** | Press kit dinamico presente; manca l'invio/composizione dei comunicati |
| 11 | Co-marketing turistico (pacchetti esperienziali) | **P** | Esperienze collegate alle ricette; manca il packaging per struttura |
| 12 | Badge "Catalizzatore di Community" | **I** | `communityCatalysts`, esposto in analytics e mostrato in dashboard |

### §4 Referral virale e loyalty
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 13 | L1 Votante Attivo: medaglia + link referral | **I** | `evaluateTier`, badge, `/referral` |
| 14 | L2 Ambasciatore: voucher 20% QR monouso | **I** | `vouchersForTier`, riscatto atomico |
| 15 | L3 Mecenate: pernottamento gratuito | **I** | idem |
| 16 | L4 Carismatico: 2° livello ≥3 **oppure** VIP/Chef in rete | **I** | `computeReferralStats` + `evaluateTier`, test |
| 17 | Privilegi L4 (moltiplicatore XP, degustazioni, eventi, Hall of Fame) | **P** | Hall of Fame e XP tracciati; accrediti evento ora implementati (`vip_guest` per il Carismatico); mancano moltiplicatore XP esplicito e priorità sulle degustazioni |
| 18 | Badge dinamici di ruolo | **I** | `issueBadge` per ogni tier |
| 19 | Talent Scout | **I** | Badge emesso a VIP in rete |
| 20 | Effetto Domino | **I** | Badge a ≥3 referral di 2° livello |
| 21 | Passaporto delle 5 Province | **I** | Calcolato sui voti per provincia |
| 22 | Certificati digitali verificabili e condivisibili | **I** | Token HMAC + `/verifica/[hash]` |
| 23 | `referral_token` firmato per ogni invito | **I** | `signToken`, test su tutti gli edge |
| 24 | Validazione solo dopo registrazione + voto/UGC | **I** | `markReferralValidated` con sorgente; unica eccezione documentata: accettazione di invito VIP nominativo (partecipazione attiva) |
| 25 | Anti-sybil: rate limiting, unicità IP, blocco auto-referral | **P** | Auto-referral e max 3 account per device; rate limit in memoria su 10 rotte sensibili (registrazione 10/min per IP: prova live 10×201 poi 429), audit dei claim; mancano verifica email/OTP e fingerprint server-side robusto |
| 26 | Audit trail completo sull'albero | **I** | `validated_at`, `validation_source`, token, uplink, tabella di audit |

### §5 UGC / Community Chef
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 27 | Variazione di ingredienti e metodi culinari | **I** | Composer con ingredienti precaricati e tecniche selezionabili |
| 28 | Scheda tecnica con diff esplicito | **I** | Vista originale vs variante, evidenza dei nuovi ingredienti |
| 29 | Upload foto/video | **P** | Campo media URL multipli con anteprima link; manca lo storage S3-compatibile con upload |
| 30 | Note sensoriali + ingredienti locali | **I** | Campo note + mappatura produttore/provincia |
| 31 | Status Community Chef | **I** | Al raggiungimento di 2 varianti, badge dedicato |
| 32 | Profilo ricettario pubblico | **P** | Ricettario visibile nel proprio profilo; manca la pagina pubblica per terzi |
| 33 | Co-branding fuori-menu con menzione autore | **P** | Adozione tracciata e tag; manca la menzione nominativa nella scheda pubblica della struttura |
| 34 | Showcooking e giurie popolari qualificate | **I** | QR di presenza emesso da **ogni** prenotazione (visitor/showcooking/giuria/VIP), con conferma presenza, pagamento alla presenza e check-in in dashboard |

### §6 Stampa, opinion leader, chef pro
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 35 | Accreditamento verificato | **I** | `/stampa`, `/api/press/accredit` |
| 36 | Doppia origine (spontanea / invito) | **I** | Registrazione libera o token invito VIP |
| 37 | Scheda tecnica ponderata (25/25/20/15/15) | **I** | `weightedTechnicalScore` + slider in `/stampa` |
| 38 | Press kit dinamici | **I** | Dossier JSON + export Markdown scaricabile (`?format=md`) con storia, filiera, engagement, varianti e valutazioni |
| 39 | Prenotazione tavole stampa | **I** | `/api/press/booking` |

### §7 Funnel turistico
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 40 | 5 categorie di esperienze | **I** | `exp_1…exp_5` in seed, sezione home |
| 41 | Riscatto voucher sulle esperienze | **I** | MF-05: il voucher si consuma al checkout della prenotazione (`resolveBookingBenefit` → `bookExperience`, `used_on_booking_id`), con un solo beneficio per prenotazione e 20% prioritario sul 10% |
| 42 | Itinerari generati dalle ricette votate | **I** | `buildItinerary` + `/api/itinerary` + pagina `/itinerario`: una tappa per provincia votata, esperienze collegate, totale prezzo, fallback dalla classifica |

### §8 Laboratorio Lean Startup
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 43 | Feature flag e A/B testing | **I** | MF-12: esperimento A/B per campagna con assegnazione stabile per device (hash + split 5-95%), copy e premio diversi per variante, metriche per variante, confidenza e vincitore (§4-octies). Restano i soli flag di laboratorio, invariati |
| 44 | Menu Lab come test di mercato | **I** | Creazione ricette sperimentali + analytics |
| 45 | Micro-survey post-voto | **I** | 1 clic dopo il voto |
| 46 | Micro-survey post-prenotazione | **I** | Provenienza + propensione di spesa (aggiunta in questa iterazione) |
| 47 | Dashboard analytics azionabili | **I** | Voti, UGC, adozioni, media tecnica, K-factor, survey, badge catalizzatore |

### §9–§12 Patrimonio, architettura, UI, protocollo
| # | Requisito | Stato | Evidenza |
| --- | --- | --- | --- |
| 48 | 12 ricette identitarie su 5 province + seed completo | **I** | `src/lib/seed.ts` |
| 49 | Stack con PostgreSQL + Redis (CTE ricorsive, cache, rate limit) | **P** | Next.js/TS/zod/QR sì; persistenza JSON (Postgres/Redis non disponibili nell'harness) |
| 50 | Architettura funzionale delle 5 schermate | **I** | Scheda ricetta, tracker post-voto, composer UGC, dashboard strutture, profilo |
| 51 | Test suite sui 4 requisiti §12.5 | **I** | 174 test su 12 file (referral 2 livelli + VIP, punteggio composto, UGC+adozione, riscatto atomico, sfide, composer, itinerari, press kit, QR di presenza, campagne, email, autorizzazioni, esperimenti A/B) |

---

## 3. Sfide di Variazione (§3.2) — implementate in questa iterazione

La struttura lancia un brief su una propria ricetta; gli utenti candidano la variante
dalla scheda ricetta; la struttura premia la migliore (o vince la più apprezzata),
che entra nel fuori-menu con menzione dell'autore e badge.

| Aspetto | Implementazione |
| --- | --- |
| Modello | `VariationChallenge` (venue, ricetta, brief, scadenza, stato, vincitrice) + `challenge_id` su `UgcVariation` |
| Regole | una sola sfida aperta per ricetta; solo la struttura proprietaria (o admin) può lanciare/chiudere; si partecipa solo a sfide aperte sulla ricetta corretta |
| API | `GET/POST /api/challenges`, `POST /api/challenges/[id]/close`, `challenge_id` accettato da `POST /api/ugc` |
| Dashboard | pannello sfide con partecipanti, like, stato, form di lancio e pulsante "Premia la migliore" |
| Scheda ricetta | banner con brief/scadenza/partecipanti, CTA al composer, tag "In gara nella sfida" e "Variante vincitrice", sezione "Sfide concluse" |
| Premiazione | adozione fuori-menu, menzione dell'autore, badge `CHALLENGE_WINNER` ("Migliore Variante"), XP |
| Test | 12 nuovi test (lancio, autorizzazioni, partecipazione, chiusura, forzatura vincitrice, errori) |

## 3-bis. Composer B2B, itinerari e press kit — implementati in questa iterazione

| Requisito | Cosa è stato fatto |
| --- | --- |
| §3.1 Composer ricetta + filiera | `createVenueRecipe` con validazione (ownership, titolo, almeno un ingrediente con produttore), ingredienti mappati su certificazione e provincia, tecniche e allergeni; form strutturato in dashboard con righe ingrediente e chips allergeni; `POST /api/recipes` con schema zod e 403 per strutture non proprietarie |
| §7 Itinerario dinamico (categoria 4) | `buildItinerary` genera una tappa per provincia dalle ricette votate (ordine di scoperta), collega l'esperienza prenotabile, calcola il totale e ricade sulla classifica se l'utente non ha voti; API `/api/itinerary`, pagina `/itinerario` con prenotazione per tappa, CTA in home e profilo |
| §6 Press kit scaricabile | `pressKitMarkdown` produce il dossier completo (storia, filiera, tecniche, allergeni, engagement, varianti UGC anche adottate, valutazioni tecniche); endpoint con `Content-Disposition` e pulsante "Scarica dossier (.md)" in `/stampa` |

## 3-ter. Accrediti evento — implementati in questa iterazione

Tutto parte dalla **prenotazione**: l'accredito non è un biglietto separato, è un
diritto che si materializza solo con il booking. Dalla regola §7.1 della SKILL ogni
prenotazione — su tutte e 5 le categorie — emette un QR di presenza; le tipologie
d'onore (showcooking, giuria popolare, ospite VIP) valgono sugli eventi dal vivo.

| Aspetto | Implementazione |
| --- | --- |
| Prenotazione | `ExperienceBooking` registrato da `bookExperience` con controllo capienza e blocco doppie prenotazioni; **obbligatoria per ogni utente** |
| Tipologia | `visitor` per ogni prenotazione; sugli eventi dal vivo Community Chef → `showcooking`, Carismatico → `vip_guest`, Mecenate/opinion leader/chef pro/critico → `popular_jury` |
| Emissione | **Ogni** prenotazione crea un `EventAccreditation` con QR firmato (`issued`), su tutte le 5 categorie |
| Sconto premio | Dal livello Ambasciatore del Gusto (sconto 20%) l'importo è calcolato come prezzo pieno − sconto, tracciato in `price_eur`/`discount_eur`/`amount_eur` |
| QR di presenza | Il QR contiene l'URL `/accredito/<token>`: apre la **conferma della presenza**, nominale e idempotente (`confirmed` + timestamp) |
| Pagamento | `payment_method` `online` (saldo immediato) o `onsite` (dovuto); dal QR il titolare salda alla presenza con `POST /api/accreditations/pay` |
| Check-in | Solo a presenza confermata e pagamento registrato, da parte della struttura proprietaria; `collectPayment` incassa all'ingresso (`checked_in`) |
| Superfici | profilo (QR, stato e importo), scheda ricetta/itinerario (scelta pagamento online/presenza + link QR), dashboard (roster con incasso e check-in) |
| API | `POST /api/experiences/[id]/book`, `GET /api/accreditations`, `POST /api/accreditations/confirm`, `POST /api/accreditations/pay`, `POST /api/accreditations/[id]/checkin`, `GET /api/venues/[id]/accreditations` |
| Test | 20 test su tipologie, sconto 20%, prenotazione di votanti/non votanti, pagamento online/alla presenza, token manomesso, conferma e pagamento di terzi, idempotenza, check-in e roster |

## 3-ter-bis. Verifica richiesta: il QR di presenza spetta a ogni utente?

**Esito della verifica sul codice precedente**: la premessa non era rispettata.

| Profilo | Stato precedente | Aspettativa richiesta | Stato attuale |
| --- | --- | --- | --- |
| Ambasciatore del Gusto (primo livello di premio, sconto 20%) — `u_ambasciatore` | **Nessun QR**: `accreditationTypeFor` → `null`, sconto mai applicato | QR + sconto 20% | QR `visitor`, prezzo €90, sconto €18, dovuti €72 |
| Votante Attivo — `u_votante` | **Nessun QR** | QR per prenotare esperienze locali | QR `visitor` su qualunque esperienza prenotata |
| Utente non votante e senza premi — `u_pend_1` | **Nessun QR** | QR per prenotare esperienze locali | QR `visitor`, pagamento alla presenza |
| Mecenate — `u_mecenate` | QR solo su eventi categoria 5 | QR sempre | QR `popular_jury` su eventi, `visitor` altrove |
| Community Chef / Carismatico / stampa | QR solo su eventi categoria 5 | QR sempre | Tipologia d'onore su eventi, `visitor` altrove |

Causa: l'emissione era subordinata a `accreditationTypeFor(user) !== null` **e** a
`experience.category === 5`, e lo sconto premio esisteva solo come voucher separato,
mai applicato al prezzo della prenotazione.

**Correzione implementata**: ogni prenotazione emette un QR; il QR apre il link di
conferma presenza **e** il pagamento sul proprio account per chi non paga online;
il check-in richiede presenza confermata e pagamento registrato (incassabile
dall'organizzatore all'ingresso).

## 4. Test automatici

`npm test` → **174/174 verdi** su 12 file, `npm run build` e `npm run typecheck` puliti (13/12/2026).

| Area | Test |
| --- | --- |
| Referral L1–L4 | propagazione, tier, sblocco VIP, pending → validated, idempotenza del peso |
| Tracciabilità | albero L1/L2, uplink, KPI e conversione, token su ogni edge, audit `validated_at`/`source` |
| Certificati | token valido, token manomesso, token di tipo diverso rifiutato |
| Punteggio composto | formula e confronto tra ricette |
| UGC | creazione, diff, adozione fuori-menu, Community Chef |
| Voucher | riscatto atomico, doppio uso, token manomesso, voucher di circuito, struttura votata |
| Sfide di Variazione | lancio, autorizzazioni, partecipazione vincolata, premiazione, adozione, badge |
| Composer B2B | ownership, ingredienti senza produttore, titolo corto, filiera preservata, visibilità struttura |
| Itinerario | tappe per provincia senza duplicati, esperienze collegate, somma prezzi, fallback classifica |
| Press kit | contenuti del dossier, varianti adottate con autore, ricetta inesistente |
| Marketing Wave 0 | normalizzazione codici e lookup, claim (finestra, unicità, conferma, device), attribuzione prenotazioni, premi monouso con scadenza, rate limit, eventi di funnel |
| Marketing Wave 1 | presenza con PIN e attribuzione staff, premio di benvenuto monouso, priorità del 20%, kit ambassador, metriche per canale |
| Marketing Wave 2 | campagne a 5 tipologie, codice dedicato che vince sul personale, budget/cap, blocco del premio a budget esaurito |
| Marketing Wave 3 | outbox email con idempotenza e opt-out per categoria, promemoria scadenze, centro notifiche, budget campagna all'80% |
| Autorizzazioni | `authz`: owner/manager/staff, admin trasversale, `accountContext`, payload `publicUser`, email mascherata, 403 sulle aree riservate |
| Esperimenti A/B | assegnazione stabile e distribuzione dello split, confidenza e lift, validazioni dell'avvio, pausa/conclusione, premio per variante fino allo sconto in prenotazione |
| QR di presenza | tipologia per ruolo/tier, QR per votanti e non votanti, sconto 20% dal primo premio, pagamenti online/alla presenza, token manomesso, conferma e pagamento di terzi, idempotenza, check-in con incasso, roster |
| Anti-frode | voto unico, auto-referral, max 3 account per dispositivo |
| Client | storage bloccato nell'iframe, retry su 401, propagazione errori |

---

## 5. Lacune residue e proposta

| Priorità | Lacuna | Sforzo | Proposta |
| --- | --- | --- | --- |
| Media | **Upload file** foto/video con storage S3-compatibile | dipende dall'harness | Oggi media URL; predisposto il campo `media_urls` |
| Media | **Profilo pubblico Community Chef** e menzione autore in scheda struttura | ~0,5 iterazione | Pagina `/chef/[id]` + citazione nominativa nel fuori-menu |
| Bassa | Enforcement privilegi L4 (accrediti evento, priorità degustazioni) | ~0,5 iterazione | Flag su prenotazioni/booking |
| Bassa | Rate limiting e verifica IP/OTP reale | dipende dall'infra | Middleware + Redis in produzione |
| Media | Provider email reale con retry, webhook di consegna e unsubscribe | dipende dall'infra | Oggi outbox demo con dispatch manuale |
| Media | Esperimenti oltre le due varianti e segmentazione per canale/provincia | ~1 iterazione | Bucket su chiave composta + analisi per segmento |

---

## 4-bis. Attribuzioni referral e premi: esito della verifica

Sintesi della revisione di prodotto (dettaglio in [`PIANO_MARKETING_FEATURE.md`](PIANO_MARKETING_FEATURE.md)):

| Ambito | Esito | Priorità |
| --- | --- | --- |
| Codice invito inserito dall'invitato | Funziona, ma **case-sensitive** e silenzioso su codice errato (prove A1/A2) | Alta |
| Recupero post-iscrizione (conversioni in presenza) | **Assente** | Alta |
| Attribuzione delle prenotazioni | **Assente**: 0 prenotazioni attribuite su 3 | Alta |
| Congruenza premi | Soglie corrette e idempotenti, ma **doppio 20%** (voucher + sconto) e premi senza scadenza | Alta |
| Riscatto voucher | Atomico ma **senza autenticazione né verifica struttura** (prova A4) | Alta |
| Canali/campagne | Un solo codice personale: nessuna lettura per canale | Media |
| Inviti pending | Nessuna scadenza né promemoria | Media |

Piano operativo: 14 feature in 4 ondate (W0 con il piano di implementazione, poi presenza,
campagne, sperimentazione), con north star *prenotazioni attribuite ogni 1.000 inviti validati*.

---

## 4-ter. Wave 0 del piano marketing implementata

Dettaglio e stato per feature: [`PIANO_MARKETING_FEATURE.md`](PIANO_MARKETING_FEATURE.md).

| Feature | Implementazione | Evidenza |
| --- | --- | --- |
| MF-01 Codice robusto | Normalizzazione (maiuscole, separatori, O→0, I/L→1), lookup `GET /api/referral/code/[code]` con nome abbreviato (`Luca M.`), errori espliciti senza bloccare l'iscrizione, alfabeto Crockford a 8 caratteri con unicità | prova live: `votant` → referrer riconosciuto; `ZZZZZZZZ` → `referralIssue: not_found` |
| MF-02 Claim | `POST /api/referral/claim` (14 giorni, device diverso, un claim), conferma referrer `POST /api/referral/claims/[id]/confirm`, validazione immediata se l'invitato ha già votato, pannello claim in profilo e referral | prova live: claim → conferma → stato `pending` (nessun voto ancora) |
| MF-04 Attribuzione prenotazioni | `referral_edge_id`, `attributed_referrer_id`, `converted_at`, fatturato per referrer, metriche per canale | `u_conv_1` prenota → attribuito a `u_chef`; fatturato €155; conversione per canale |
| MF-05 Premi monouso | Voucher consumato al checkout (`used_on_booking_id`), scadenza 90/180 giorni, `expireVouchers`, riscatto autenticato dalla struttura | ambasciatore: €180 −20% = €144 con voucher `redeemed`; seconda prenotazione €60 a prezzo pieno |
| MF-11 base | Rate limit (registrazione 10/min, lookup 30/min, claim 5/h, riscatto 30/min), audit eventi | test dedicati su `rateLimit` |
| P0 parziali | `/api/auth/users` solo staff, riscatto voucher autenticato e vincolato alla struttura, `nosniff`/`no-referrer` | probe 403 senza admin; 401 al riscatto anonimo |

Test: **102** (25 nuovi in `tests/marketing.test.ts`). Restano fuori Wave 0: auth reale, Postgres, notifiche email.

---

## 4-quater. Wave 1 del piano marketing implementata (presenza, premio invitato, kit, dashboard)

| Feature | Implementazione | Evidenza |
| --- | --- | --- |
| MF-06 Premio di benvenuto | Nuovo `RewardType` `welcome_10_percent` (-10%), TTL **60 giorni** (`VOUCHER_TTL_DAYS.welcome_10_percent`), emesso **una sola volta** alla validazione del referral (primo voto, prima variante UGC o conferma claim) da `grantWelcomeReward`; `resolveBookingBenefit` applica **un solo** beneficio con il **20% prioritario** e motivazione testuale esplicita | test: TTL 60 giorni, nessun premio se l'edge resta `pending`, unico su più voti, priorità 20% su 10% |
| MF-03 Presenza (motore) | `attributed_venue_id` sull'edge; `dailyPin(venueId)` = HMAC del giorno a 6 caratteri; `POST /api/referral/onsite` per il claim da QR del tavolo; `GET /api/venues/[id]/pin` e `POST /api/venues/[id]/attribution` (owner/admin + PIN, finestra **180 giorni**, auto-conferma) | prova live: PIN `F5A4D3` visibile a `u_ristoratore`, rifiutato a `u_chef`; PIN errato → 403; cliente registrato → edge `staff` confermato |
| MF-03 Presenza (UI) | `InlineClaim` dentro il pannello di voto (dopo il voto, se non c'è referrer); `TableAttribution` su `/t/[token]` con QR del tavolo e codice al tavolo; pannello staff `VenueStaffPanel` in `/dashboard` con PIN del giorno e form di attribuzione | pagine 200 e flusso curl end-to-end |
| MF-08 Kit ambassador | `/kit`: codice a 8 caratteri in grande, QR personale, modalità schermo intero per mostrarlo al tavolo, 3 messaggi pronti con copia immediata, condivisione WhatsApp/Telegram, card stampabile (`window.print` + `@media print`), link dal hub `/referral` | build + pagina |
| MF-10 Dashboard marketing | `/marketing`: KPI aggregati (inviti, validati, prenotazioni attribuite, fatturato, conversione, K-factor), filtro per canale, funnel inviti→validati→convertiti→prenotazioni + premi emessi/usati, serie 14 giorni, tabella eventi di funnel senza dati personali; payload esteso `series`, `events`, `funnel` | test su forma del payload e assenza di email/nomi negli eventi |
| P0 residuo | `GET /api/auth/demo-users` sostituisce l'endpoint con le email (solo id, nome, ruolo, tier, codice; 404 con `DEMO_MODE=0`), usato da `client.ts` e dal selettore in header | test `demoUsers` + mock client |

Test: **116** totali (14 nuovi in `tests/wave1.test.ts`). Restano fuori Wave 1: invio email al
referrer, lettura del QR con la fotocamera, export CSV della dashboard.

---

## 4-quinquies. Wave 2 — campagne con codice dedicato (MF-07)

| Aspetto | Implementazione | Evidenza |
| --- | --- | --- |
| Modello | `Campaign` con `code`, `kind` (spettacolo, festival, evento ancillare, esperienza cantine, hotel partner), referrer, struttura, finestra, `budget_eur`, `reward_cap`, stato; `campaign_id` su edge e voucher | 5 campagne nel seed, una per tipologia |
| Codici dedicati | Il codice campagna risolve referrer + campagna (`resolveCode`) e prevale sul codice personale; funziona per iscrizione, claim post-iscrizione e attribuzione staff; il lookup pubblico mostra nome campagna e tipologia | `festa1` → Festival del Verdicchio, referente `Alessandro G.`; `VOTANT` resta personale |
| Budget e cap | Premio di benvenuto addebitato alla campagna: emissione bloccata a cap raggiunto o budget esaurito, campagna in pausa/conclusa non emette, eventi `campaign_cap_reached` e `campaign_budget_exhausted`; in prenotazione un premio di campagna non supera il budget residuo | test: cap 1 ⇒ 1 solo premio; budget 4 € vs sconto 4,5 € ⇒ "budget campagna esaurito" |
| Gestione | `POST /api/campaigns` (owner/admin, codice unico anche contro i codici invito), `PATCH /api/campaigns/[id]` (pausa, budget, cap, fine), `GET /api/campaigns?venue_id=|mine=1` | prova live: creazione → codice `CPZEMPGC`; budget 0 e struttura altrui rifiutati |
| Dashboard | Tabella "Per campagna" con inviti, validati, prenotazioni, € attribuiti, premi/cap, barra budget e stato; filtro KPI per campagna; pannello di creazione/pausa in `/dashboard` | festival: 4 inviti, 1 prenotazione, €95, budget usato €19 su €1200 |

Test: **133** totali (17 nuovi in `tests/wave2.test.ts`). Restano fuori: date personalizzate di inizio/fine dalla UI,
cap distinti per tipologia di premio, export CSV per campagna.

---

## 4-sexies. Wave 3 — lifecycle ed email transazionali (MF-09)

| Aspetto | Implementazione | Evidenza |
| --- | --- | --- |
| Outbox | `Notification` con tipo, categoria, oggetto, testo, destinatario, stato (`queued`, `sent`, `suppressed`), `dedupe_key`, date di creazione/Programmazione/invio/lettura; `NotificationSettings` per utente | 4 comunicazioni seed nel profilo di `u_ambasciatore`, `u_conv_1`, `u_a_f1` |
| Eventi coperti | Claim ricevuto (al referrer), claim confermato (all'invitato), invito validato (a chi ha invitato), premio di benvenuto, premio in scadenza a 7 giorni, premio usato in struttura, prenotazione confermata con QR di presenza, budget campagna ≥80% | prova live: claim → email in coda al referrer; conferma → email all'invitata; voto → "Invito validato" |
| Preferenze e privacy | Interruttore email + opt-in per categoria (referral, premi, prenotazioni, campagne); le comunicazioni bloccate restano a registro come `suppressed` con evento `email_suppressed` | prova live: opt-out su "premi" → premio di benvenuto registrato come non inviato |
| Invio | Worker demo `POST /api/notifications/dispatch` (un utente svuota la propria coda, l'admin tutta), idempotente; in produzione job + provider con retry | prova live: 1 in coda → `sent: 1`, secondo dispatch `sent: 0` |
| Centro notifiche | Sezione "Comunicazioni e notifiche" in `/profilo` (ancora `#comunicazioni`): contatori totali/da leggere/in coda/bloccate, filtri per categoria, dettaglio con data di consegna, "Invia in coda", "Segna tutte come lette", preferenze | pagina 200, riepilogo `{total: 1, queued: 1}` dopo il claim |
| Osservabilità | `marketingMetrics.email` (totali, coda, inviate, soppresse, per tipo) e contatori nella dashboard `/marketing`; eventi `email_queued`, `email_sent`, `email_suppressed` | dashboard con conteggi live |

Test: **148** totali (15 nuovi in `tests/wave3.test.ts`). Restano fuori: provider SMTP reale, retry/backoff,
webhook di consegna, doppio opt-in e unsubscribe one-click.

---

## 4-septies. Modello admin/utenti e autorizzazioni (audit e correzione)

**Esito dell'audit: non era un solo errore di permessi, mancava il modello.** Il profilo
non mostrava "tutto" per un unico difetto: (a) il modello dati non aveva appartenenze alle
strutture né uno scope per account — l'owner era ricavato da `venue.owner_user_id` e
l'admin era solo una stringa di ruolo; (b) alcune API di lettura non applicavano alcun
controllo (analitiche struttura, QR tavolo, elenco inviti VIP) e le metriche globali erano
aperte a ogni account autenticato; (c) i payload incorporavano l'intero oggetto `User`
degli altri utenti, con email e `device_id`.

| Intervento | Dettaglio |
| --- | --- |
| Modello | Nuova entità `VenueMembership` (`owner`, `manager`, `staff`) nel seed per tutte le strutture, con esempi reali (staff di sala, manager di Menu Lab); `SCHEMA_VERSION` 9 |
| Autorizzazioni | Nuovo modulo `src/lib/authz.ts`: `isAdmin`, `membershipFor`, `canManageVenue` (owner/manager/admin), `canOperateVenue` (anche staff), `canViewGlobalMetrics`, `managedVenues`, `accessibleVenues`, `accountContext` |
| Payload | `publicUser` (solo id, nome, ruolo, tier) in grafo referral e UGC; il titolare riceve i propri dati senza `device_id`; `maskEmail` per gli inviti nominativi visti dalla struttura |
| API serrate | `/api/referral/metrics` (solo admin), `/api/venues/[id]/analytics` (auth + owner/manager), `/api/venues/[id]/qr` (auth + struttura), `/api/venues/[id]/accreditations`, `/api/invites/vip` GET/POST (scope + email mascherata), `/api/campaigns` (solo campagne delle strutture gestite), `/api/vouchers/redeem`, PIN e attribuzione staff (membership), sfide (owner/manager) |
| Nuove API | `GET /api/auth/me` (identità + permessi per header), `GET /api/admin/overview` (solo admin, aggregati senza dati personali), `GET /api/venues?mine=1` |
| UI | Profilo con pannello "Accesso e permessi" e agenda admin riservata; dashboard struttura solo sulle proprie strutture con avviso "area riservata"; marketing con vista riservata; header che mostra Marketing e Dashboard solo a chi ha i permessi |

Prove live: analytics anonimo 401, utente normale 403, owner 200; metriche utente 403, admin
200; QR creato solo dall'owner (201), rifiutato a un utente normale (403); inviti VIP 401 da
anonimo, email mascherata alla struttura, completa solo all'admin; `venues?mine=1` risponde
`[v_bellini]` a una staff, tre strutture a un owner, sei all'admin; `referral/me` non contiene
più email o `device_id` di altri utenti. Test: **159** totali (11 nuovi in `tests/authz.test.ts`).

---

## 4-octies. Sperimentazione A/B delle campagne (MF-12)

La campagna può essere trasformata in un esperimento controllato: due varianti della
proposta (copy della landing + valore del premio di benvenuto), assegnazione **stabile**
per device, metriche separate per variante, confidenza statistica e verdetto tracciato.

| Aspetto | Implementazione | Evidenza |
| --- | --- | --- |
| Modello | `Campaign.experiment`: `CampaignExperiment` con `status` (`running`, `paused`, `ended`), `split_b_pct`, `primary_metric`, `sample_goal`, `variants{A,B}` (`label`, `headline`, `welcome_pct`), `started_at`, `ended_at`, `winner`; `ReferralEdge.experiment_variant` e `RewardVoucher.experiment_variant`; `SCHEMA_VERSION` 10 | seed: `cmp_festival` con esperimento in corso, split 50%, premio 10% (A) vs 15% (B), 14 esposizioni demo |
| Assegnazione | `src/lib/experiment.ts`: hash FNV-1a su `esperimento:device`, bucket 0-99, `pickVariant` con split configurabile. Stessa chiave → stessa variante; il device è la chiave usata sia dalla landing sia dall'iscrizione | test: 20 chiamate sulla stessa chiave → 1 solo bucket; split 10/50/90 → quote 5-16% / 44-56% / 84-96% su 2.000 chiavi |
| Esposizione | `POST /api/campaigns/[id]/experiment/assign` (pubblico, rate limit 60/min): restituisce variante, copy e premio; registra `experiment_exposed` una sola volta per visitatore, con chiave hashata (nessun dato personale) | test: seconda chiamata `repeated: true`, nessun nuovo evento; l'evento non contiene il device in chiaro |
| Landing | `/invito/[code]` riconosce anche i codici campagna e mostra la copy della variante assegnata (`CampaignVariantBanner`), con fallback server-rendered | pagina live con codice `FESTA1` |
| Premio per variante | `grantWelcomeReward` usa `variants[variant].welcome_pct` e scrive `value_pct` + `experiment_variant` sul voucher; lo sconto in prenotazione eredita il valore (`resolveBookingBenefit`) | test: variante B al 25% → voucher 25% e sconto 11,25 € su 45 €; motivazione "premio di benvenuto 25% applicato" |
| Metriche per variante | `campaignExperimentResults`: esposizioni, inviti, validati, prenotazioni, fatturato, premi emessi/usati, tasso della metrica primaria, lift di B su A, confidenza (test z a due proporzioni), campione pronto, raccomandazione in italiano | seed: A 2 inviti / B 1 invito, 8 vs 6 esposizioni, confidenza ~50%, raccomandazione "mancano 28 ad A e 29 a B" |
| Gestione | `POST /api/campaigns/[id]/experiment` (avvio con validazioni 5-95% split, campione ≥10, testi 8-120 caratteri, premio 5-30%), `PATCH` (pausa, ripresa, split, conclusione con vincitore automatico o forzato). Permessi: organizzazione, referrer della campagna, owner/manager della struttura | test: split 96, campione 5, testo corto, premio 40% e metrica inventata rifiutati; pausa sospende le esposizioni; concluso non si riapre |
| Dashboard | Pannello A/B in `/dashboard` (per campagna, pulsante "A/B") e in `/marketing` (campagna selezionata): card A/B con metriche, confidenza, lift, raccomandazione e comandi; colonna "A/B" nella tabella campagne | pagine live con `cmp_festival` |
| Audit | Eventi `experiment_started`, `experiment_exposed`, `experiment_updated`, `experiment_concluded` con esperimento, campagna, variante, split e vincitore | test: eventi presenti dopo avvio, modifica e conclusione |

Test: **174** totali (15 nuovi in `tests/experiment.test.ts`). Restano fuori: esperimenti
multivariante (>2), segmentazione dell'assegnazione (canale, provincia), calcolo della
dimensione campione a priori e blocco automatico al raggiungimento della significatività.

---

## 5-bis. Idoneità alla produzione

La revisione tecnica completa è in [`REVISIONE_PRODUZIONE.md`](REVISIONE_PRODUZIONE.md).
Sintesi: copertura funzionale alta (42/51 requisiti, 91% ponderato), **production readiness ≈ 4/10**
(dalla revisione precedente: payload PII ridotti, elenco utenti chiuso, rate limit attivo,
modello di autorizzazione per strutture, outbox email, campagne con budget) e **gate di go-live
1/12**. Restano bloccanti identità reale, segreto HMAC, pagamenti con PSP, persistenza
transazionale e migrazioni.

| Priorità | Rischi bloccanti (P0) | Prova |
| --- | --- | --- |
| Identità | Utente identificato dall'header `X-User-Id`, senza password né sessione | impersonificazione di `u_carismatico` riuscita |
| Privacy | `GET /api/auth/users` pubblico con email di tutti gli utenti | 43 utenti restituiti senza auth |
| Crittografia | Segreto HMAC di default hardcoded | `/api/health` → `using_demo_secret: true` |
| Pagamenti | "Pagato" è un flag applicativo, nessun PSP/webhook | `service.ts:1066` |
| Persistenza | JSON riscritto in blocco, nessun lock/transazione | `store.ts` |
| Migrazioni | Cambio schema ⇒ reset dal seed | probe: 49 → 43 utenti, backup creato solo dalla patch |

Hardening applicato: `/api/health`, header `Referrer-Policy: no-referrer` + `nosniff` +
`Permissions-Policy`, `poweredByHeader: false`, backup `db.json.bak-*` prima di ogni reset
di schema. Restano aperti gli 8 rischi P1 (anti-sybil, verifica email, moderazione UGC,
scadenza token, regolamento del concorso, osservabilità, dipendenze, rate limiting).

---

## 6. Struttura tecnica rilevante

```
src/lib/domain.ts      token HMAC, statistica referral, tier, albero, uplink, KPI, certificati, punteggi
src/lib/service.ts     attribuzione, voucher/campagne, grafo, leaderboard, notifiche, esperimenti A/B, dashboard
src/lib/authz.ts       ruoli, appartenenze, permessi di struttura e aree riservate
src/lib/experiment.ts  assegnazione stabile (hash + split), confidenza a due proporzioni, lift
src/lib/ratelimit.ts   finestre in memoria per registrazione, claim, lookup, riscatto, campagne, esperimenti
src/lib/seed.ts        SCHEMA_VERSION 10, 12 ricette, grafo, campagne, esperimento A/B demo, notifiche
src/app/referral       hub referral (link, QR, albero, audit, Hall of Fame, certificati)
src/app/kit            kit ambassador (codice, QR, messaggi pronti, card stampabile)
src/app/marketing      dashboard marketing: funnel, canali, campagne, email, esperimenti A/B
src/app/dashboard      dashboard struttura: ricette, sfide, QR, attribuzione, campagne, A/B
src/app/profilo        dati personali, accesso e permessi, centro notifiche
src/app/api/campaigns  campagne (creazione, pausa) + esperimento A/B (quadro, avvio, assign pubblico)
src/app/api/notifications outbox email, preferenze, dispatch, letture
src/app/api/admin      overview di piattaforma (solo admin); /api/auth/me per identità e permessi
src/app/api/challenges sfide di Variazione (lancio, lista con statistiche, premiazione)
src/app/invito/[code]  landing invito e landing campagna con variante A/B
src/app/verifica/[hash] verifica pubblica certificato
src/app/t/[token]      scansione QR tavolo → voto
src/app/v/[token]      scansione QR voucher → riscatto atomico
src/app/accredito/[token] QR di presenza → conferma + pagamento
tests/                 174 test su 12 file (domain, referral, challenges, features, accreditations,
                       marketing, wave1, wave2, wave3, authz, esperimenti, client)
```

Persistenza: `data/db.json` con `schema_version` (reset automatico al cambio schema);
in produzione il layer è sostituibile con PostgreSQL + Redis come da §10.1.
