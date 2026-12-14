# Marche in Tavola — Piattaforma Multi-Sided MarTech per l'Enogastronomia delle Marche

Implementazione della piattaforma descritta in
`system_instruction_e_agent_skill_piattaforma_concorsi_enogastronomici_marche.md`.

Stack: **Next.js 15 (App Router) + React 19 + TypeScript**, validazione `zod`,
QR generati con `qrcode`, persistenza su file JSON (`data/db.json`) con seed
applicato al primo avvio. In produzione il layer di persistenza è sostituibile
con PostgreSQL + Redis (specifica §10.1).

**Stato al 13 dicembre 2026** · branch `arena/9957fc9e-multi-side-platform-enogastron` · commit
`b413c03` · schema dati **10** · **174 test** verdi · typecheck e build di produzione puliti ·
copertura SKILL 42/51 requisiti (91% ponderato). La piattaforma è una **demo end-to-end
completa**, non ancora idonea al go-live: rischi, prove e piano di rimedio sono in
[`REVISIONE_PRODUZIONE.md`](REVISIONE_PRODUZIONE.md), requisito per requisito in
[`STATO_IMPLEMENTAZIONE.md`](STATO_IMPLEMENTAZIONE.md).

## Avvio

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 174 test (dominio, referral, sfide, composer, itinerari, accrediti, marketing, wave1, wave2, wave3, authz, esperimenti A/B, client)
npm run typecheck
npm run build
```

## Ecosistema a 4 lati

| Lato | Superficie | Cosa fa |
| --- | --- | --- |
| Ristoratori / hotel | `/dashboard` | Ricette in gara e Menu Lab, **Sfide di Variazione** con premiazione, inviti VIP nominativi, QR tavolo/camera, riscatto voucher, adozione varianti UGC come fuori-menu, analytics e micro-survey |
| Votanti / Community Chef | `/`, `/ricetta/[id]`, `/iscriviti`, `/profilo` | Voto, variante Re-Cook, tracker referral, badge, voucher QR, status Community Chef |
| Opinion leader / stampa / chef pro | `/stampa` | Accreditamento, scheda tecnica ponderata, press kit dinamico, prenotazione tavola stampa, accettazione invito VIP |
| Organizzatori / territorio | `/`, `/itinerario`, `/lab` | Esperienze turistiche (5 categorie), itinerario dinamico dalle ricette votate, feature flag A/B, metriche virali e di redemption |
| Referral marketing | `/referral`, `/invito/[code]`, `/verifica/[hash]`, `/kit` | Hub referral con link + QR, albero invitati L1/L2, uplink, audit trail, Hall of Fame e certificati verificabili; landing invito personale o campagna, kit ambassador stampabile |
| Marketing e campagne | `/marketing`, `/dashboard` | Dashboard marketing riservata all'organizzazione (funnel, canali, campagne, budget, email), campagne con codice dedicato e pannello A/B per campagna |
| Scansione on-premise | `/t/[token]`, `/v/[token]` | I QR contengono un URL: voto dal tavolo e riscatto voucher atomico dal lato struttura |
| QR di presenza | `/accredito/[token]`, `/dashboard`, `/profilo` | Ogni prenotazione emette un QR: conferma la presenza, consente il pagamento alla presenza e il check-in in dashboard |

## Modello di dominio

- **Referral multi-livello** — `pending` → `validated` al primo voto/UGC
  dell'invitato; conteggio diretto (L1–L3) e di secondo livello (L4).
- **Tier**: Votante Attivo (1 voto), Ambasciatore del Gusto (5 diretti),
  Mecenate del Territorio (10 diretti), Carismatico del Gusto (≥3 referral di
  2° livello validati **oppure** Opinion Leader / Chef pro / critico in rete).
- **Voucher**: sconto 20% (L2) e pernottamento gratuito (L3), erogati una sola
  volta per soglia, token QR firmati HMAC, **riscatto atomico** e
  non duplicabile.
- **Punteggio composto**: `voti×1 + varianti UGC×5 + like UGC×0.5 +
  endorsement VIP×10 + media tecnica×0.5`.
- **Valutazione tecnica ponderata**: territoriale 0.25, materie prime 0.25,
  tecnica 0.20, equilibrio 0.15, innovazione 0.15.
- **Anti-frode**: voto unico per ricetta, auto-referral bloccato, massimo 3
  account per dispositivo, token firmati HMAC, rate limit sulle rotte sensibili.
  Nota: i token non hanno scadenza propria — la validità temporale è del premio
  (`expires_at` del voucher); revoca e scadenza del token sono nel piano di rimedio.

## API principali

```
POST /api/vote                      POST /api/auth/register
GET  /api/referral/me               GET  /api/vouchers/me
POST /api/vouchers/redeem           POST /api/ugc
POST /api/ugc/[id]/adopt            POST /api/ugc/[id]/like
POST /api/invites/vip               POST /api/invites/accept
POST /api/press/accredit            POST /api/press/evaluate
GET  /api/press/kit/[recipeId]      POST /api/press/booking
GET  /api/experiences               POST /api/experiences/[id]/book
GET  /api/leaderboard               GET  /api/stats
GET  /api/lab/flags                 POST /api/lab/flags
POST /api/lab/survey                GET  /api/venues/[id]/analytics
POST /api/venues/[id]/qr
GET  /api/referral/me               GET  /api/referral/leaderboard
GET  /api/itinerary                 POST /api/recipes (composer B2B completo)
POST /api/experiences/[id]/book     GET  /api/accreditations
GET  /api/health                    POST /api/accreditations/confirm
GET  /api/referral/code/[code]      POST /api/referral/claim
GET  /api/referral/claims           POST /api/referral/claims/[id]/confirm
GET  /api/referral/metrics
POST /api/accreditations/pay
POST /api/accreditations/[id]/checkin
GET  /api/venues/[id]/accreditations
GET  /api/press/kit/[recipeId]?format=md
GET  /api/challenges                POST /api/challenges
POST /api/challenges/[id]/close
GET  /api/auth/me                   GET  /api/admin/overview        GET  /api/venues?mine=1
GET  /api/campaigns                 POST /api/campaigns             PATCH /api/campaigns/[id]
GET  /api/campaigns/[id]/experiment POST /api/campaigns/[id]/experiment
PATCH /api/campaigns/[id]/experiment
POST /api/campaigns/[id]/experiment/assign   (pubblico, assegnazione variante A/B)
GET  /api/notifications             PATCH /api/notifications/settings
POST /api/notifications/dispatch    POST /api/notifications/read
GET  /api/venues/[id]/pin           POST /api/venues/[id]/attribution
POST /api/referral/onsite           GET  /api/auth/demo-users       (demo, DEMO_MODE=0 ⇒ 404)
```

### Prenotazione, QR di presenza e pagamento

**Ogni utente prenota e riceve un QR**: la prenotazione è l'unico presupposto dell'ingresso
e ogni booking — su tutte e 5 le categorie di esperienza — emette un QR firmato. Vale per
chi ha raggiunto almeno un livello di premio (con **sconto 20%** applicato dal livello
Ambasciatore del Gusto) e vale anche per i votanti e per i non votanti che prenotano
un'esperienza locale.

Il QR apre `/accredito/<token>`: qui si **conferma la presenza** (nominale e idempotente),
si vede l'importo e si **paga alla presenza** per chi non ha saldato online, perché nella
prenotazione non tutti pagano in anticipo. La pagina indirizza al proprio account e
registra il saldo; l'organizzatore può incassare all'ingresso e registrare il check-in dal
roster in dashboard, che è consentito solo a presenza confermata e pagamento registrato.

Tipologie: `visitor` (ogni prenotazione), `showcooking` (Community Chef), `vip_guest`
(Carismatico del Gusto), `popular_jury` (Mecenate, Opinion Leader, chef pro, critica) sui
soli eventi dal vivo.

### Attribuzione referral (Wave 0 marketing)

Il codice invito è normalizzato (maiuscole, spazi, O/0, I/L) e verificato prima
dell'invio, con conferma “Invitato da …”. Chi si iscrive senza codice può fare
**claim entro 14 giorni**, con conferma del referrer. Le prenotazioni vengono
**attribuite** al referral validato (`referral_edge_id`) e il fatturato è leggibile
per canale (`/api/referral/metrics`). Il premio 20% è **unico**: si consuma come
voucher al checkout e scade dopo 90 giorni (180 per il pernottamento).

### Presenza, premi e kit (Wave 1 marketing)

Chi è al tavolo può attribuire l'invito in tre modi: **QR del tavolo** (`/t/[token]`),
**codice detto al personale** o **attribuzione staff** dalla dashboard con il **PIN del
giorno** (`GET /api/venues/[id]/pin`, sola struttura). L'attribuzione staff vale fino a
**180 giorni** dall'iscrizione e auto-conferma il referral.

Il premio di benvenuto **-10%** (`welcome_10_percent`) viene emesso una sola volta alla
validazione del referral e dura **60 giorni**; su una prenotazione si applica **un solo**
beneficio, con il **20% prioritario**.

- `/kit` — kit ambassador: codice, QR personale a schermo intero, messaggi pronti, card stampabile.
- `/marketing` — dashboard: KPI, filtro per canale, funnel, serie 14 giorni, eventi senza dati personali.
- `/dashboard` — pannello staff con PIN del giorno e attribuzione in presenza.

Endpoint aggiunti: `POST /api/referral/onsite`, `GET /api/venues/[id]/pin`,
`POST /api/venues/[id]/attribution`, `GET /api/auth/demo-users` (solo id/nome/ruolo/tier/codice,
nessuna email; `DEMO_MODE=0` ⇒ 404).

### Campagne con codice dedicato (Wave 2 marketing)

Ogni campagna ha un **codice dedicato** e una tipologia — spettacolo, festival, evento
ancillare, esperienza cantine, hotel partner — con **budget sconti** e **cap premi**. Il
codice campagna vale per iscrizione, claim e attribuzione staff e vince sul codice
personale; il premio di benvenuto che ne deriva è addebitato alla campagna e si blocca
quando cap o budget sono esauriti.

- `GET /api/campaigns` — elenco con metriche (`?venue_id=`, `?mine=1`).
- `POST /api/campaigns` — creazione riservata a struttura/organizzazione, codice unico anche rispetto ai codici invito.
- `PATCH /api/campaigns/[id]` — pausa/ripresa, budget, cap, fine campagna.
- `/marketing` — confronto campagne accanto ai canali, con barra del budget.
- `/dashboard` — pannello della struttura per creare e mettere in pausa le campagne.

Codici seed: `TEATR0` (spettacolo), `FESTA1` (festival), `EVENT0` (evento ancillare),
`CANT1N` (esperienza cantine), `A1BERG` (hotel partner).

### Ruoli, appartenenze e aree riservate

Ogni account ha un ruolo personale e, se lavora in struttura, una o più **appartenenze**
(`VenueMembership`: `owner`, `manager`, `staff`). L'admin dell'organizzazione è trasversale.
I permessi non si deducono dal "primo utente" o dall'essere registrati: passano da
`src/lib/authz.ts` (`canManageVenue`, `canOperateVenue`, `accountContext`).

- `/profilo` — solo dati dell'account (referral, premi, prenotazioni, comunicazioni) più il pannello "Accesso e permessi"; l'agenda admin compare solo per l'organizzazione.
- `/dashboard` — solo le strutture che l'account gestisce (`/api/venues?mine=1`); lo staff di sala opera (QR, attribuzione, riscatto) ma non vede analitiche né campagne.
- `/marketing` — riservata all'admin: metriche globali, campagne e budget.
- `GET /api/auth/me` — identità e permessi per header e pagine; `GET /api/admin/overview` — aggregati di piattaforma solo admin.
- I payload espongono `publicUser` (id, nome, ruolo, tier): mai email o `device_id` di altri utenti; gli inviti nominativi mostrano l'email mascherata alla struttura.

### Comunicazioni e lifecycle (Wave 3 marketing)

Le email transazionali passano da un **outbox persistente**: ogni evento (claim ricevuto,
claim confermato, invito validato, premio di benvenuto, premio in scadenza o usato,
prenotazione confermata, budget campagna all'80%) crea una comunicazione con chiave di
idempotenza, così non si duplica mai. Le preferenze dell'utente valgono per categoria
(referral, premi, prenotazioni, campagne) e le comunicazioni bloccate restano a registro
come `suppressed`.

- `GET /api/notifications` — centro notifiche con riepilogo e preferenze (`?category=`).
- `PATCH /api/notifications/settings` — interruttore email e opt-in per categoria.
- `POST /api/notifications/dispatch` — worker demo: consegna la coda (utente: la propria, admin: tutte).
- `POST /api/notifications/read` — segna come lette.
- `/profilo#comunicazioni` — sezione "Comunicazioni e notifiche": contatori, filtri, dettaglio con data di invio, invio manuale della coda e preferenze.
- `/marketing` — contatori email per la redazione (in coda, inviate, bloccate).

### A/B testing nelle campagne (Wave 4 / MF-12)

Una campagna può diventare un **esperimento a due varianti**: cambiano la copy della
landing e il valore del premio di benvenuto, mentre l'assegnazione resta **stabile per
device** (hash `esperimento:device` su bucket 0-99, split configurabile 5-95%). Lo stesso
invitato non cambia variante: nessuna esposizione duplicata, nessun dato personale negli
eventi (la chiave è hashata).

- `POST /api/campaigns/[id]/experiment/assign` — pubblico: variante, copy e premio.
  Una sola esposizione per visitatore, rate limit 60/min.
- `GET|POST|PATCH /api/campaigns/[id]/experiment` — quadro con metriche per variante,
  avvio (split, campione minimo, metrica primaria, testi, premi), pausa/ripresa,
  aggiornamento dello split, conclusione con vincitore automatico o forzato.
- Metriche per variante: esposizioni, inviti, validati, prenotazioni, fatturato, premi
  emessi e usati, tasso della metrica primaria, **lift** di B su A e **confidenza** con
  test z a due proporzioni (sotto il 95% non si dichiara un vincitore).
- Il premio emesso porta con sé variante e valore applicato: lo sconto in prenotazione
  usa il valore della variante (es. 10% in A, 15% in B), così costo e redemption restano
  riconciliabili con budget e cap della campagna.
- UI: pulsante **A/B** per campagna in `/dashboard`, pannello e colonna A/B in `/marketing`;
  la landing `/invito/[codice]` riconosce anche i codici campagna e mostra la variante.
- Esperimento demo nel seed: campagna `FESTA1` (split 50%, premio 10% vs 15%, 14 esposizioni).

### Sfide di Variazione

La struttura lancia un brief su una propria ricetta (`POST /api/challenges`); gli
utenti candidano la variante dalla scheda ricetta (`challenge_id` in `POST /api/ugc`);
la struttura premia la migliore (`POST /api/challenges/[id]/close`), che entra nel
fuori-menu della ricetta con badge "Migliore Variante" per l'autore.

## Dati seed

12 ricette identitarie su tutte e 5 le province (PU, AN, MC, FM, AP), 6
strutture con appartenenze `owner`/`manager`/`staff`, 45 utenti demo per ogni ruolo e tier,
grafo referral con edge validati e in attesa, badge e certificati firmati, 7 voucher,
varianti UGC, valutazioni tecniche, 5 esperienze turistiche, 5 campagne con codice dedicato
(una con esperimento A/B in corso), comunicazioni email di esempio e 24 ingredienti storici
per la timeline 1987–2025.

Lo stato vive in `data/db.json`: al cambio di `SCHEMA_VERSION` (oggi **10**) il file viene
sostituito dal seed dopo un backup `data/db.json.bak-<timestamp>`; `rm -f data/db.json*`
riporta la demo allo stato iniziale.

Il selettore "Utente demo" nell'header cambia identità (`X-User-Id`), così ogni
lato dell'ecosistema è esplorabile senza login reale. L'identità è salvata su
localStorage con fallback su cookie e memoria: nella preview in iframe, dove lo
storage può essere bloccato, il client rigenera l'utente demo e ritenta la
richiesta su `401` senza perdere la pubblicazione della variante.

## Design

Riferimenti visivi (vedi `src/app/globals.css`):

1. **Tavola ingredienti per periodo storico** — fascia verde oliva, slider
   temporale blu con pillole bianche, mosaico denso di tile con dimensione
   proporzionale alla rarità del presidio.
2. **Fever secret social network** — barre statistiche orizzontali con numeri
   enormi, label micro in maiuscolo, bordi neri netti, pannello laterale con
   freccia e claim.

Vincolo rispettato: **nessuna emoji e nessuna iconografia "masseria"** — solo
geometria tipografica, colore pieno e bordi netti.

## Stato attuale e limiti noti

| Area | Pronto | Manca per la produzione |
| --- | --- | --- |
| Referral e premi | codici robusti, claim, presenza, voucher monouso, campagne con budget, kit, A/B | verifica email/OTP, revoca token |
| Dati e autorizzazioni | `VenueMembership`, aree riservate, payload minimi, email mascherata, rate limit | autenticazione reale (oggi header `X-User-Id`), PostgreSQL transazionale |
| Comunicazioni | outbox idempotente, opt-out per categoria, centro notifiche, contatori | provider email reale, retry, webhook di consegna, unsubscribe one-click |
| Pagamenti | prenotazione, QR di presenza, pagamento alla presenza, accrediti | PSP con webhook, idempotenza, rimborsi, `paid` derivato dal PSP |
| Operazioni | health check, metriche di funnel, eventi di audit | log strutturati, alert, CI/E2E, segreto `PLATFORM_SECRET` obbligatorio |

Verdetto sintetico: **demo solida, go-live no** (gate 1/12). Dettaglio, prove e sprint di
rimedio in [`REVISIONE_PRODUZIONE.md`](REVISIONE_PRODUZIONE.md).
