# Revisione di produzione — Marche in Tavola

Perimetro: branch `arena/9957fc9e-multi-side-platform-enogastron`, codice verificato il **13 dicembre 2026**
(commit `b413c03`, schema dati **10**, 174 test verdi, typecheck e build puliti).
Documento di riferimento: `STATO_IMPLEMENTAZIONE.md` (51 requisiti della SKILL).
Questa è la **seconda revisione**: la prima (commit `420a5a3`) è citata qui solo per confronto.

---

## 0. Verdetto in una riga

**La copertura della SKILL è alta (42/51 requisiti, 91% ponderato) e la piattaforma è una demo
end-to-end credibile, ma NON è idonea al go-live**: mancano identità reale, segreto di firma
obbligatorio, pagamenti con PSP, persistenza transazionale e adempimenti del concorso.

| Dimensione | Prima revisione | Oggi | Nota sintetica |
| --- | --- | --- | --- |
| Copertura funzionale SKILL | 8,9/10 (40 I) | **9,1/10** (42 I, 9 P, 0 M) | Campagne, lifecycle, autorizzazioni e A/B completati |
| Sicurezza e identità | 2/10 | **3/10** | Payload minimi, aree riservate, rate limit; identità ancora su header |
| Integrità e persistenza dati | 3/10 | **3/10** | Sempre JSON riscritto in blocco, nessuna transazione |
| Pagamenti e denaro | 1/10 | **1/10** | Nessun PSP: `paid` è un flag applicativo |
| Privacy/GDPR e legale | 2/10 | **3/10** | Meno PII esposta, email mascherata; nessuna informativa né retention |
| Operazioni e osservabilità | 2/10 | **3/10** | Health check, eventi di funnel, dashboard; nessun log/alert |
| Qualità del codice e test | 6/10 | **7/10** | 77 → 174 test, dominio isolato; ancora zero CI/E2E |
| UX e accessibilità | 6/10 | **6/10** | Flussi completi; accessibilità non verificata |

**Production readiness complessiva: circa 4/10** (era 3,5/10). Il lavoro delle ondate ha chiuso
molti difetti applicativi; i blocchi rimasti sono infrastrutturali e restano quelli che contano
per aprire al pubblico.

---

## 1. Cosa è cambiato dalla prima revisione

| Area | Prima | Ora | Stato |
| --- | --- | --- | --- |
| Elenco utenti con email | Pubblico (`/api/auth/users`) | Solo admin (403 agli altri) | **Chiuso** |
| Payload referral | Email e `device_id` di terzi | `publicUser` (id, nome, ruolo, tier); solo la propria email all'interessato | **Chiuso** |
| Metriche globali | Aperte a ogni account | Solo organizzazione; analytics/QR/VIP/riscatto legati all'appartenenza | **Chiuso** |
| Modello di autorizzazione | Owner dedotto da `venue.owner_user_id` | `VenueMembership` `owner`/`manager`/`staff` + `src/lib/authz.ts` | **Chiuso** |
| Rate limiting | Assente | 10 rotte sensibili con finestre in memoria (registrazione 10/min per IP) | **Mitigato** (non distribuito) |
| Anti-sybil | Solo cap device | Cap device + rate limit + audit dei claim + attribuzione con PIN | **Mitigato** (niente OTP) |
| Email transazionali | Assenti | Outbox persistente idempotente, opt-out per categoria, centro notifiche | **Mitigato** (nessun provider) |
| Campagne e premi | Premi senza budget | Codice dedicato, budget sconti, cap premi, blocco a esaurimento | **Chiuso** (logica) |
| Sperimentazione | Solo flag di laboratorio | A/B per campagna: assegnazione stabile, premio per variante, confidenza | **Chiuso** (logica) |
| Test | 77 | **174** su 12 file, typecheck e build verdi | **Migliorato**, no CI |
| Identità | Header `X-User-Id` | Invariato | **Aperto** (P0) |
| Segreto HMAC | Default hardcoded | Invariato (`using_demo_secret: true`) | **Aperto** (P0) |
| Pagamenti | Flag `paid` | Invariato | **Aperto** (P0) |
| Persistenza | JSON in blocco | Invariata (debounce 300 ms, nessun lock) | **Aperto** (P0) |
| Migrazioni | Reset dal seed | Reset dal seed **con backup automatico** | **Mitigato** |
| Concorso a premio | Nessun regolamento | Invariato | **Aperto** (P1) |

---

## 2. Copertura funzionale: i 9 requisiti parziali

| # | Requisito | Cosa manca davvero | Impatto se si va live così |
| --- | --- | --- | --- |
| 9 | Vetrina/badge vincitore e posizionamento prioritario | Gestione editoriale di vetrina/newsletter | Le strutture non percepiscono il premio di visibilità promesso |
| 10 | Media amplification / press coverage | Invio e composizione dei comunicati | Il lato stampa resta consultazione, non ufficio stampa |
| 11 | Co-marketing turistico | Packaging per struttura (hotel + ristorante) | Pacchetti vendibili solo manualmente |
| 17 | Privilegi L4 | Moltiplicatore XP, priorità degustazioni | Il livello Carismatico vale meno di quanto promesso |
| 25 | Anti-sybil | Verifica email/OTP, fingerprint server-side, rate limit distribuito | Fabbricazione di account e premi ancora possibile (P1) |
| 29 | Upload foto/video | Storage S3, pipeline immagini, antivirus, validazione URL | Solo URL esterni: nessun controllo contenuti (P1-3) |
| 32 | Profilo pubblico Community Chef | Pagina `/chef/[id]` | Il talento non è scopribile fuori dal proprio account |
| 33 | Co-branding fuori-menu | Menzione nominativa nella scheda struttura | Riconoscibilità parziale per l'autore |
| 49 | PostgreSQL + Redis | Persistenza transazionale, cache, rate limit distribuito | **Bloccante** (P0-5/P0-6) |

Chiusi in queste ondate: #41 (voucher al checkout delle esperienze), #43 (A/B con assegnazione
stabile e metriche per variante).

---

## 3. Registro dei rischi di produzione

Severità: **P0** = bloccante per il go-live · **P1** = alta, da chiudere prima dell'apertura al
pubblico · **P2** = media, da pianificare nel primo trimestre.
Stato: **aperto** · **mitigato** (danno ridotto, causa presente) · **chiuso**.

### P0 — Bloccanti

| ID | Area | Rischio | Evidenza aggiornata | Stato |
| --- | --- | --- | --- | --- |
| **P0-1** | Identità | L'utente è determinato dall'header `X-User-Id`, senza password, sessione o firma | `src/lib/api.ts`; prova: `GET /api/referral/me` con `X-User-Id: u_carismatico` → 200 con i dati di Elena Vitale | **Aperto** |
| **P0-2** | Privacy | Endpoint che esponevano email di tutti | `/api/auth/users` ora 403 senza admin; `/api/referral/me` non contiene email né device di terzi; `demo-users` senza email | **Chiuso** (residuo: senza sessione resta valido P0-1) |
| **P0-3** | Crittografia | Segreto HMAC con default hardcoded se `PLATFORM_SECRET` non è impostata | `/api/health` → `using_demo_secret: true`; `src/lib/domain.ts:19` | **Aperto** |
| **P0-4** | Pagamenti | "Pagato" è solo `payment_status = 'paid'` scritto dall'app, senza PSP, webhook o idempotenza | `service.ts` (`bookExperience`, `confirmAccreditationPayment`) | **Aperto** |
| **P0-5** | Persistenza | Stato in un unico JSON riscritto in blocco ogni 300 ms, nessun lock, nessuna transazione | `src/lib/store.ts` | **Aperto** |
| **P0-6** | Migrazioni | Se `schema_version` non coincide, il DB viene sostituito col seed | `store.ts`; backup `data/db.json.bak-*` creato prima del reset | **Mitigato** (perdita non risolta) |

### P1 — Alte

| ID | Area | Rischio | Evidenza aggiornata | Stato |
| --- | --- | --- | --- | --- |
| **P1-1** | Anti-frode | L'anti-sybil si basa su `X-Device-Id`, header controllato dal client | 12 registrazioni con device diversi: 10×201 poi **429**; il cap è 3 account per device, aggirabile ruotando l'header | **Mitigato** |
| **P1-2** | Identità | Registrazione senza password e senza verifica email; `email_verified: true` nel seed | `api/auth/register/route.ts` | **Aperto** |
| **P1-3** | UGC / media | `media_urls` non validati lato server e resi come link | `api/ugc/route.ts` | **Aperto** |
| **P1-4** | QR e token | Token senza scadenza né revoca (voucher, accrediti, inviti, referral) | `signToken` senza `exp`; la scadenza è del premio, non del token | **Aperto** |
| **P1-5** | Legale | Concorso a premio senza regolamento, deposito, garanzie, fiscalità | Nessun documento; nessuna accettazione T&C al voto | **Aperto** |
| **P1-6** | Operazioni | Nessun log strutturato, tracing o alert | `grep console.` vuoto; metriche solo dentro la UI | **Aperto** (mitigato dalle metriche) |
| **P1-7** | Dipendenze | 3 vulnerabilità note (2 high): `zod < 4.6.6`, `postcss` via `next` | `npm audit` su next 15.5.29 / zod 3.25.76 | **Aperto** |
| **P1-8** | API | Rate limiting solo su 10 delle 56 rotte | `grep -rl "rateLimit(" src/app/api` = 10 | **Mitigato** |
| **P1-9** | Privacy / email | L'outbox salva destinatario e corpo in chiaro nel JSON; nessun provider reale | `state.notifications` in `data/db.json`; `POST /api/notifications/dispatch` è un worker demo | **Aperto** (nuovo) |

### P2 — Medie

| ID | Area | Rischio | Evidenza / nota |
| --- | --- | --- | --- |
| **P2-1** | Performance | `db()` rilegge e parsa l'intero JSON; liste non paginate | `store.ts`, `/api/ugc`, `/api/leaderboard` |
| **P2-2** | Denaro | Importi in float; nessun rimborso o cancellazione; regola di sconto non congelata sull'accredito | `bookingPrice`, `resolveBookingBenefit` |
| **P2-3** | Prenotazioni | Nessun no-show o lista d'attesa; capienza coerente solo su singola istanza | `bookExperience` |
| **P2-4** | Durabilità | `persistSoon` con debounce 300 ms: un crash perde l'ultima scrittura | `store.ts` |
| **P2-5** | Media | Nessuna pipeline immagini/antivirus, nessuna quota | assente |
| **P2-6** | Accessibilità | Contrasti, focus, ARIA e tastiera non verificati | nessun audit |
| **P2-7** | Qualità | 174 test unitari, **zero** E2E/contract test, nessuna CI | `package.json` |
| **P2-8** | Errori | Catch silenziosi nello store, nessun correlation id | `store.ts`, `api.ts` |
| **P2-9** | Email | Nessun provider reale: coda demo, consegna manuale | `dispatch` |
| **P2-10** | Campagne | Budget e cap calcolati a runtime senza transazione: due prenotazioni concorrenti possono superare il budget | `campaignRewardRoom`, `campaignBudgetUsed` |
| **P2-11** | Esperimenti A/B | La chiave device è controllata dal client (un reset cambia variante) e il verdetto non è automatico | `src/lib/experiment.ts`, `recordCampaignExperimentExposure` |
| **P2-12** | Rate limit | Finestre in memoria: si azzerano al riavvio e non valgono con più istanze | `src/lib/ratelimit.ts` |

### P3 — Basse

`robots.txt`/`sitemap` assenti · nessun banner cookie/consenso analytics · nessuna
localizzazione oltre l'italiano · nessun export dati utente (portabilità GDPR) ·
nessun archivio storico degli esperimenti conclusi.

---

## 4. Prove eseguite in questa revisione

| # | Prova | Comando (sintesi) | Esito |
| --- | --- | --- | --- |
| 1 | Elenco utenti senza credenziali | `GET /api/auth/users` | **403** (era 200 con 43 email) |
| 2 | Elenco utenti come admin | `GET /api/auth/users` + `X-User-Id: u_admin` | 200 |
| 3 | Impersonificazione | `GET /api/referral/me` con `X-User-Id: u_carismatico` | **200** → P0-1 confermato |
| 4 | PII nel payload | analisi di `/api/referral/me` | Solo la propria email; nessuna email di terzi, nessun `device_id` |
| 5 | Metriche globali | `GET /api/referral/metrics` anonimo / utente / admin | 401 / 403 / 200 |
| 6 | Aggregati di piattaforma | `GET /api/admin/overview` con utente normale | 403 |
| 7 | Scope delle strutture | `GET /api/venues?mine=1` come `u_hotel` | `[v_conero, v_offida]` |
| 8 | Rate limit registrazione | 12 × `POST /api/auth/register` con device diversi | 10×201, poi **429** |
| 9 | Segreto di firma | `GET /api/health` | `using_demo_secret: true` → P0-3 confermato |
| 10 | Assegnazione A/B | `POST /api/campaigns/cmp_festival/experiment/assign` due volte con lo stesso device | stessa variante, `repeated: true`, eventi senza PII |
| 11 | Esperimento e premio per variante | iscrizione con codice campagna + voto + prenotazione | variante B → premio 20% → 45 € scontati a 36 € |
| 12 | Qualità | `npm test`, `npm run typecheck`, `npm run build` | 174/174, 0 errori, build verde |
| 13 | Dipendenze | `npm audit --omit=dev` | 3 vulnerabilità (2 high, 1 moderate) |

Le prove 3, 9 e 13 sono le controprove negative ancora aperte: identità, segreto e dipendenze.

---

## 5. Hardening applicato nelle ondate (W0 → MF-12)

| Intervento | File | Effetto |
| --- | --- | --- |
| Codici normalizzati, claim 14 giorni, attribuzione prenotazioni, premio monouso | `service.ts` | Attribuzione corretta e passivo premi sotto controllo |
| Rate limit in memoria (10 rotte), audit eventi | `src/lib/ratelimit.ts` | Abuso banale bloccato; non distribuito |
| Presenza con PIN, kit ambassador, dashboard marketing | `service.ts`, `/kit`, `/marketing` | Conversioni in presenza catturate e misurate |
| Campagne con codice dedicato, budget e cap | `service.ts`, `/api/campaigns` | I premi non possono superare il finanziamento |
| Outbox email idempotente, preferenze, dispatch | `service.ts`, `/api/notifications` | Comunicazioni tracciate e non duplicate |
| Modello di autorizzazione per strutture | `src/lib/authz.ts` | Aree riservate reali, payload minimi |
| Esperimenti A/B con assegnazione stabile | `src/lib/experiment.ts` | Lettura sperimentale dei dati senza duplicazioni |
| Health check, header di sicurezza, backup prima del reset | `api/health`, `next.config.mjs`, `store.ts` | Diagnosi e protezione dei token nei path |

Questi interventi **riducono il danno**: i P0 restano tali.

---

## 6. Piano di rimedio (aggiornato a cosa manca davvero)

### Sprint 1 — Identità e dati (sblocca il rischio legale e tecnico)

1. **Auth reale**: sessioni httpOnly firmate (Auth.js) con magic link/OTP; ruoli e appartenenze
   verificate server-side; `X-User-Id` rimosso o confinato dietro `DEMO_MODE` già esistente.
2. **`PLATFORM_SECRET` obbligatoria**: rifiuto all'avvio se assente; rotazione e revoca dei token.
3. **PostgreSQL + migrazioni versionate**, transazioni su prenotazioni, voucher, accrediti, premi
   di campagna e contatori degli esperimenti.
4. **Rate limit distribuito** (Redis) sulle 46 rotte ancora scoperte, verifica email e OTP.
5. **Aggiornamento dipendenze** (`zod` ≥ 4.6.7, `next` all'ultima patch) e `zod` su tutte le rotte.

*Criterio*: nessuna rotta modifica dati senza sessione valida; migrazione con dati senza perdite;
pen test interno su impersonificazione e sybil superato.

### Sprint 2 — Denaro, contenuti, conformità

1. **PSP reale** (Stripe): PaymentIntent, webhook firmati, idempotency key, riconciliazione,
   rimborsi; `paid` derivato solo da eventi del PSP.
2. **Importi in centesimi** e snapshot della regola di sconto sull'accredito.
3. **Moderazione UGC** e validazione URL (solo https, whitelist domini).
4. **Storage media** S3 con upload firmati, limiti, strip EXIF, antivirus.
5. **GDPR**: informativa, basi giuridiche, retention, export/cancellazione, DPA fornitori.
6. **Provider email** con retry, webhook di consegna, unsubscribe one-click; outbox senza PII in
   chiaro o cifrata a riposo.

*Criterio*: pagamento di test end-to-end con rimborso riconciliato; nessun URL non validato;
data breach drill con cancellazione account completa.

### Sprint 3 — Concorso, operazioni, qualità

1. **Regolamento del concorso** e adempimenti (DPR 430/2001), criteri di giuria pubblicati,
   fiscalità premi, età minima.
2. **Osservabilità**: log strutturati con correlation id, metriche esportate, alert su 5xx e coda.
3. **CI/CD** con test unitari + E2E Playwright sui 5 flussi critici (voto, referral, UGC,
   prenotazione, QR) e ambienti staging/produzione separati.
4. **Accessibilità** (WCAG 2.2 AA) e collaudo con screen reader.
5. **Esperimenti**: blocco automatico alla significatività, archiviazione dei risultati, chiave di
   assegnazione indipendente dal client.

*Criterio*: go-live checklist tutta verde su staging con carico simulato.

---

## 7. Go-live gate (checklist bloccante)

- [ ] Autenticazione reale e rimozione dell'impersonificazione via header — **aperto (P0-1)**
- [x] Nessun endpoint pubblico espone email o dati personali — **chiuso** (utenti solo admin, payload minimi, email mascherata)
- [ ] `PLATFORM_SECRET` configurata, ruotata, token con scadenza e revoca — **aperto (P0-3, P1-4)**
- [ ] PostgreSQL con migrazioni versionate e backup testati (restore < 1 h) — **aperto (P0-5/P0-6)**
- [ ] PSP con webhook e riconciliazione; nessun `paid` impostabile dall'app — **aperto (P0-4)**
- [ ] Rate limiting e verifica email attivi; test anti-sybil superato — **parziale** (10/56 rotte, niente OTP)
- [ ] Informativa privacy, consenso, retention e cancellazione account — **aperto**
- [ ] Regolamento del concorso depositato e criteri di giuria pubblicati — **aperto**
- [ ] Log, metriche, alert e health check monitorati — **parziale** (health e metriche sì, log/alert no)
- [ ] CI con E2E sui flussi critici; dipendenze senza vulnerabilità high — **aperto (P1-7, P2-7)**
- [ ] Accessibilità verificata e collaudo con utenti reali — **aperto**
- [ ] Runbook e piano di ripristino — **aperto**

**Stato attuale: 1 voce su 12 soddisfatta** (dati personali nelle API), **2 parziali**
(rate limiting/verifica email, osservabilità), 9 aperte.

---

## 8. Cosa funziona bene (da non rifare)

- **Confini di dominio puliti**: token HMAC, punteggio composto, grafo referral, voucher,
  campagne ed esperimenti vivono in `domain.ts` / `service.ts` / `experiment.ts` con test dedicati.
- **Firma e verifica dei token corrette**: manomissione respinta; il problema è la chiave, non
  l'algoritmo.
- **Modello di autorizzazione esplicito**: appartenenze alle strutture, permessi centralizzati in
  `authz.ts`, payload `publicUser`, email mascherata.
- **Attribuzione e premi riconciliabili**: edge tracciati, budget e cap di campagna, premio che
  porta con sé variante e valore applicato.
- **Risposte API coerenti** (`{ok, …}`), errori di dominio espliciti, codici 401/403/400/429.
- **Nessun `dangerouslySetInnerHTML`**, rendering React: XSS testuale assente; resta il vettore
  `href` dei media (P1-3).
- **Data directory esclusa da Git**: nessun PII nei commit.
- **174 test unitari** su 12 file, con copertura dei flussi critici e delle regressioni trovate
  nelle ondate.

---

## 9. Sintesi per la decisione

| Domanda | Risposta |
| --- | --- |
| La SKILL è implementata? | Sì per il 91% ponderato: 42 requisiti su 51, 9 parziali, nessuno assente |
| Si può mostrare a un cliente/investitore? | Sì: demo end-to-end con identità demo dichiarata e dashboard reali |
| Si può aprire al pubblico con premi e pagamenti? | **No**: P0-1, P0-3, P0-4, P0-5 sono bloccanti |
| Quanto manca? | 2–3 sprint (≈6–8 settimane con 2 sviluppatori) per P0/P1; piano completo ~4 mesi |
