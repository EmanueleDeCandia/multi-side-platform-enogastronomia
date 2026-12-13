# Revisione di produzione — Marche in Tavola

Perimetro: branch `arena/9957fc9e-multi-side-platform-enogastron`, codice verificato il **13 dicembre 2026**
(commit `420a5a3` + hardening di questa revisione), stato demo riazzerato.
Documento di riferimento: `STATO_IMPLEMENTAZIONE.md` (51 requisiti della SKILL).

---

## 0. Verdetto in una riga

**La copertura funzionale della SKILL è alta (40/51 implementati, 89% ponderato), ma la piattaforma
NON è idonea alla produzione**: mancano identità reale, persistenza transazionale, pagamenti veri e
adempimenti del concorso. Come demo navigabile è solida; come sistema che incassa denaro e gestisce
dati personali di terzi no.

| Dimensione | Valutazione | Nota sintetica |
| --- | --- | --- |
| Copertura funzionale SKILL | **8,9/10** | 40 implementati, 11 parziali, 0 mancanti |
| Sicurezza e identità | **2/10** | Auth demo via header, impersonificazione totale, PII esposta |
| Integrità e persistenza dati | **3/10** | JSON riscritto in blocco, reset su cambio schema, nessuna transazione |
| Pagamenti e denaro | **1/10** | Nessun PSP: "pagato" è solo un flag applicativo |
| Privacy/GDPR e legale | **2/10** | Nessuna informativa, consenso, retention; concorso a premio non regolamentato |
| Operazioni e osservabilità | **2/10** | Nessun log/metrica/alert; health check aggiunto in questa revisione |
| Qualità del codice e test | **6/10** | 77 test unitari verdi, dominio ben isolato; nessun E2E/CI |
| UX e accessibilità | **6/10** | Flussi completi e coerenti; accessibilità non verificata |

**Production readiness complessiva: circa 3,5/10** — servono 2–3 sprint di lavoro infrastrutturale
prima di un go-live con utenti reali (vedi §6).

---

## 1. Verifica del report `STATO_IMPLEMENTAZIONE.md`

Conteggi ricalcolati sul file: **51 righe, 40 I, 11 P, 0 M**, nessun numero duplicato o mancante →
la sintesi del report è corretta. Il valore ponderato (89%) è aritmeticamente giusto ma misura
*solo la copertura della SKILL*, non l'idoneità alla produzione.

Incoerenze trovate e corrette:

| # | Incoerenza | Correzione |
| --- | --- | --- |
| 1 | Requisito #51 diceva "34 test" | Ora **77 test** |
| 2 | §3-ter apriva con "l'accredito è un diritto che si materializza solo con il booking di un evento dal vivo (categoria 5)" | Superato dalla regola §7.1 della SKILL: **ogni** prenotazione emette QR |
| 3 | Sezione `3-ter-bis` precedeva `3-ter` | Riordinate in ordine cronologico |
| 4 | Requisito #17 diceva "manca l'enforcement dei benefit (accrediti evento)" | Gli accrediti evento ora esistono; resta mancante il moltiplicatore XP e la priorità degustazioni |

Nota di metodo: i requisiti "I" sono verificati su codice e smoke test, non da un collaudo
indipendente. Nessun requisito è stato marcato I senza evidenza puntuale nel report.

---

## 2. Cosa manca dal punto di vista funzionale (11 parziali)

| # | Requisito | Cosa manca davvero | Impatto se si va live così |
| --- | --- | --- | --- |
| 9 | Vetrina/badge vincitore e posizionamento prioritario | Gestione editoriale di vetrina/newsletter | Le strutture non percepiscono il premio di visibilità promesso |
| 10 | Media amplification / press coverage | Invio e composizione dei comunicati | Il lato stampa resta consultazione, non ufficio stampa |
| 11 | Co-marketing turistico | Packaging per struttura (hotel + ristorante) | Pacchetti vendibili solo manualmente |
| 17 | Privilegi L4 | Moltiplicatore XP, priorità degustazioni | Il livello Carismatico vale meno di quanto promesso |
| 25 | Anti-sybil | Rate limiting, IP, OTP, verifica email | **Frode referral e premi** (vedi P3) |
| 29 | Upload foto/video | Storage S3, pipeline immagini, antivirus | Solo URL esterni, nessun controllo contenuti |
| 32 | Profilo pubblico Community Chef | Pagina `/chef/[id]` | Il talento non è scopribile fuori dal proprio account |
| 33 | Co-branding fuori-menu | Menzione nominativa nella scheda struttura | Riconoscibilità parziale per l'autore |
| 41 | Riscatto voucher sulle esperienze | Applicazione del voucher al checkout | Sconto premio automatico c'è, il voucher QR no |
| 43 | A/B testing | Assegnazione per utente e metriche per variante | Nessuna lettura sperimentale dei dati |
| 49 | PostgreSQL + Redis | Persistenza vera, cache, rate limit | Bloccante (vedi P5) |

---

## 3. Registro dei rischi di produzione

Severità: **P0** = bloccante per il go-live · **P1** = alta, da chiudere prima dell'apertura al pubblico ·
**P2** = media, da pianificare nel primo trimestre · **P3** = bassa, miglioramento continuo.

### P0 — Bloccanti

| ID | Area | Rischio | Evidenza | Impatto |
| --- | --- | --- | --- | --- |
| **P0-1** | Identità | L'utente è determinato dall'header `X-User-Id`, senza password, sessione o firma | `src/lib/api.ts:15-18`; probe P2 | Chiunque impersona chiunque, **incluso l'admin**: voti, ricette, chiusura sfide, check-in, payout |
| **P0-2** | Privacy | `GET /api/auth/users` è pubblico e restituisce id, **email**, ruolo, tier e codice referral di tutti | `src/app/api/auth/users/route.ts`; probe P1 (43 utenti, email admin inclusa) | Violazione GDPR art. 5/32, data breach immediato |
| **P0-3** | Crittografia | Il segreto HMAC ha un default hardcoded, usato se `PLATFORM_SECRET` non è impostata | `src/lib/domain.ts:19`; probe P4 (`using_demo_secret: true`) | Token QR/certificati **falsificabili**: voucher, accrediti, inviti |
| **P0-4** | Pagamenti | "Pagamento online" è solo `payment_status = 'paid'` scritto dall'app, senza PSP, webhook o idempotenza | `src/lib/service.ts:1066` | Incassi non verificabili, frode banale, nessuna riconciliazione contabile |
| **P0-5** | Persistenza | Stato in un unico JSON riscritto in blocco ogni 300 ms, nessun lock, nessuna transazione | `src/lib/store.ts:60-77` | Perdita delle ultime scritture su crash; corruzione con più istanze; single point of failure |
| **P0-6** | Migrazioni | Se `schema_version` non coincide, il DB viene **sostituito col seed** | `src/lib/store.ts:36-58`; probe P7 | Un deploy che cambia schema cancella i dati reali (mitigato dal backup introdotto in questa revisione, non risolto) |

### P1 — Alte

| ID | Area | Rischio | Evidenza | Impatto |
| --- | --- | --- | --- | --- |
| **P1-1** | Anti-frode | L'anti-sybil si basa su `X-Device-Id`, header controllato dal client; nessun rate limit | probe P3: 6 registrazioni 201 in sequenza girando l'header | Fabbricazione di account, referral e premi |
| **P1-2** | Identità | Registrazione senza password e senza verifica email; `email_verified: true` nel seed | `api/auth/register/route.ts:6`; `seed.ts:19` | Account su email altrui, nessun recupero credenziali |
| **P1-3** | UGC | `media_urls` non validati lato server e resi come `<a href>` | `api/ugc/route.ts:34`; `ricetta/[id]/page.tsx:164` | Link `javascript:`/`data:` cliccabili, contenuti illeciti non moderati |
| **P1-4** | QR | Token senza scadenza né revoca, trasportati nell'URL | payload `{kind, id}`; log di richiesta mostrano il token | QR fotografato resta valido per sempre; token nei log |
| **P1-5** | Legale | Concorso a premio senza regolamento, deposito, garanzie e trattamento fiscale | nessun documento; nessuna accettazione T&C al voto | Sanzioni e contestazioni sui premi (DPR 430/2001) |
| **P1-6** | Operazioni | Nessun log strutturato, metrica, tracing o alert | `grep console.` vuoto | Incidenti non diagnosticabili, nessun SLO |
| **P1-7** | Dipendenze | 3 vulnerabilità note (2 high): `postcss` via `next`, `zod < 4.6.6` | `npm audit` su next 15.5.29 / zod 3.25.76 | DoS su input voluminosi (zod), advisory CSS (postcss) |
| **P1-8** | API | Rate limiting assente su tutte le 36 rotte | `grep rateLimit` vuoto | Abuso di voto, registrazioni, pagamenti, export press kit |

### P2 — Medie

| ID | Area | Rischio | Evidenza |
| --- | --- | --- | --- |
| **P2-1** | Performance | `db()` rilegge/parsa l'intero JSON e le liste non sono paginate | `store.ts:79-84`; `/api/ugc`, `/api/leaderboard` |
| **P2-2** | Denaro | Importi in float e sconto ricalcolato dal tier corrente, senza snapshot della regola; nessun rimborso/cancellazione | `bookingPrice` in `service.ts` |
| **P2-3** | Prenotazioni | Nessuna cancellazione, no-show, lista d'attesa; capienza coerente solo su singola istanza | `bookExperience` |
| **P2-4** | Durabilità | `persistSoon` con debounce 300 ms: un crash immediato perde l'ultima scrittura | `store.ts:72-77` |
| **P2-5** | Media | Nessuna pipeline immagini/antivirus, nessuna quota | assente |
| **P2-6** | Accessibilità | Contrasti, focus, ARIA e navigazione da tastiera non verificati | nessun audit |
| **P2-7** | Qualità | 77 test unitari, **zero** E2E/contract test e nessuna CI | `package.json` |
| **P2-8** | Errori | Catch silenziosi nello store, nessun correlation id nelle risposte | `store.ts`, `api.ts` |
| **P2-9** | Email | Nessun invio transazionale (inviti VIP, referral, conferme) | assente |

### P3 — Basse

`robots.txt`/`sitemap` assenti · nessun banner cookie/consenso analytics · `X-Powered-By` (rimosso in questa revisione) ·
nessuna localizzazione oltre l'italiano · nessun export dati utente (portabilità GDPR).

---

## 4. Prove eseguite (smoke di sicurezza)

| # | Prova | Comando (sintesi) | Esito |
| --- | --- | --- | --- |
| P1 | Elenco utenti senza credenziali | `GET /api/auth/users` | 43 utenti con **email** restituiti (200) |
| P2 | Impersonificazione | `GET /api/referral/me` con `X-User-Id: u_carismatico` | Dati personali di Elena Vitale (email, tier, XP) senza auth |
| P3 | Sybil | 6 × `POST /api/auth/register` con `X-Device-Id` diverso | **6/6 → 201** |
| P4 | Segreto | `GET /api/health` | `using_demo_secret: true` |
| P5 | Header | `curl -I /` | `Referrer-Policy`, `nosniff`, `Permissions-Policy` presenti; `X-Powered-By` rimosso |
| P6 | Sfida token | modifica dell'ultimo byte del token | 409/rifiuto (firma HMAC corretta) |
| P7 | Perdita dati su deploy | `schema_version` 5 → 4, processo nuovo | DB sostituito col seed; backup `data/db.json.bak-*` creato dalla patch |

La P6 è la controprova positiva: la crittografia è corretta, il problema è **la gestione del segreto**.

---

## 5. Hardening applicato in questa revisione (basso rischio)

| Intervento | File | Effetto |
| --- | --- | --- |
| Health check operativo | `src/app/api/health/route.ts` | Stato storage, schema atteso, segreto configurato, conteggi (nessun PII) |
| Header di sicurezza | `next.config.mjs` | `Referrer-Policy: no-referrer` (protegge i token nel path), `nosniff`, `Permissions-Policy`, `poweredByHeader: false` |
| Backup prima del reset | `src/lib/store.ts` | Copia `data/db.json.bak-<timestamp>` (max 5) prima di qualunque riavvio da seed |
| Endpoint utenti chiuso | `src/app/api/auth/users/route.ts` | P0-2: elenco con email solo per lo staff (403 agli altri) |
| Riscatto voucher autenticato | `src/app/api/vouchers/redeem/route.ts` | P2: solo la struttura proprietaria, con audit; niente riscatto anonimo |
| Rate limiting di base | `src/lib/ratelimit.ts` | Registrazione, lookup codici, claim, riscatto (in-memory) |
| Test e build | — | 102/102 verdi, typecheck e build puliti |

Questi interventi **riducono il danno**, non chiudono i P0.

---

## 6. Piano di rimedio

### Sprint 1 — Identità, dati, sicurezza (sblocca il rischio legale/tecnico)

1. **Auth reale**: sessioni httpOnly firmate (NextAuth/Auth.js) con email OTP o magic link; ruoli e ownership verificati server-side; rimozione dell'header `X-User-Id` anche in demo (o dietro flag `DEMO_MODE`).
2. **Chiudere `/api/auth/users`** e qualunque endpoint che espone PII senza ruolo admin.
3. **`PLATFORM_SECRET` obbligatoria** in produzione: rifiuto all'avvio se assente; rotazione token e invalidazione dei QR emessi.
4. **PostgreSQL + migrazioni** (Prisma o SQL versionato), transazioni su prenotazioni/voucher/accrediti, indici sui lookups, backup automatici con PITR.
5. **Rate limiting** (Redis) su auth, voto, registrazione, pagamento, QR; verifica email e OTP.
6. **Zod su tutte le rotte** e aggiornamento dipendenze (`next` patch, `zod` ≥ 4.6.6).

*Criterio di accettazione*: nessuna rotta modifica dati senza sessione valida; pen test interno su impersonificazione e sybil superato; migrazione da DB vuoto a DB con dati senza perdite.

### Sprint 2 — Denaro, contenuti, conformità

1. **PSP reale** (Stripe): PaymentIntent, webhook firmati, idempotency key, riconciliazione, rimborsi; `paid` derivato solo da eventi del PSP.
2. **Importi in centesimi interi** e snapshot della regola di sconto applicata sull'accredito.
3. **Moderazione UGC** (coda + segnalazioni) e validazione URL (solo https, whitelist domini media).
4. **Storage media** S3 con upload firmati, limiti, strip EXIF, antivirus.
5. **GDPR**: informativa, base giuridica, consenso survey, retention, export/cancellazione, DPA fornitori, registro trattamenti.
6. **Email transazionali** (inviti, conferme, ricevute).

*Criterio di accettazione*: un pagamento di test end-to-end con rimborso riconciliato; nessun URL esterno non validato; data breach drill con cancellazione account completa.

### Sprint 3 — Concorso, operazioni, qualità

1. **Regolamento del concorso** e deposito/adempimenti (DPR 430/2001), criteri di giuria pubblicati, fiscalità premi, età minima.
2. **Osservabilità**: log strutturati con correlation id, metriche (K-factor, redemption, conversion), alert su errori 5xx e coda pagamenti.
3. **CI/CD** con test unitari + E2E Playwright sui 5 flussi critici (voto, referral, UGC, prenotazione, QR), ambienti staging/produzione separati.
4. **Accessibilità** (WCAG 2.2 AA) e collaudo con screen reader.
5. **Runbook**: rotazione segreti, ripristino backup, gestione incidenti, contatti struttura.

*Criterio di accettazione*: go-live checklist sotto tutta verde su staging con carico simulato.

---

## 7. Go-live gate (checklist bloccante)

- [ ] Autenticazione reale e rimozione dell'impersonificazione via header
- [ ] Nessun endpoint pubblico espone email o dati personali
- [ ] `PLATFORM_SECRET` configurata, ruotata, token con scadenza e revoca
- [ ] PostgreSQL con migrazioni versionate e backup automatici testati (restore < 1 h)
- [ ] PSP integrato con webhook e riconciliazione; nessun `paid` impostabile dall'app
- [ ] Rate limiting e verifica email attivi; test anti-sybil superato
- [ ] Informativa privacy, consenso, retention e cancellazione account
- [ ] Regolamento del concorso depositato e criteri di giuria pubblicati
- [ ] Log, metriche, alert e health check monitorati
- [ ] CI con E2E sui flussi critici; dipendenze senza vulnerabilità high
- [ ] Accessibilità verificata e collaudo con utenti reali
- [ ] Runbook e piano di ripristino

**Stato attuale: 1 voce su 12 soddisfatta** (health check); le altre sono P0/P1 sopra.

---

## 8. Cosa funziona bene (da non rifare)

- **Confini di dominio puliti**: token HMAC, punteggio composto, grafo referral, voucher e accrediti vivono in `domain.ts`/`service.ts` con test dedicati (77 verdi).
- **Firma e verifica dei token corrette**: manomissione respinta (prova P6); il problema è la chiave, non l'algoritmo.
- **Risposte API coerenti** (`{ok, ...}`), errori di dominio espliciti e codici HTTP corretti (401/403/409).
- **Nessun `dangerouslySetInnerHTML`** e rendering React: XSS di contenuto testuale non presente; resta il vettore `href` dei media (P1-3).
- **Data directory esclusa da Git**: nessun PII nei commit.
- **UI completa sui 4 lati** con flussi verificati live (voto, referral, UGC, sfide, prenotazione, QR, press kit).

---

## 9. Sintesi per la decisione

| Domanda | Risposta |
| --- | --- |
| La SKILL è implementata? | Sì per l'89% ponderato: 40 requisiti su 51, gli altri 11 sono parziali e nessuno è assente |
| Si può mostrare a un cliente/investitore? | Sì, come demo end-to-end con identità demo dichiarata |
| Si può aprire al pubblico con premi e pagamenti? | **No**: P0-1…P0-6 sono bloccanti |
| Quanto manca? | 2–3 sprint (≈6–8 settimane con 2 sviluppatori) per i P0/P1; tutto il piano in ~4 mesi |
