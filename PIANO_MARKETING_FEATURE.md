# Piano Marketing Features — attribuzione referral e premi

Documento di prodotto/marketing che precede il piano di implementazione.
Perimetro: meccaniche di attribuzione del referral, assegnazione e congruenza dei premi,
conversioni in presenza. Riferimenti: `STATO_IMPLEMENTAZIONE.md` (§4 referral),
`REVISIONE_PRODUZIONE.md` (rischi tecnici), SKILL (§4.1–§4.3).
Verifica sul codice del branch `arena/9957fc9e-multi-side-platform-enogastron` — 13 dicembre 2026
(commit `363c81b`, schema dati **10**, 174 test verdi).

> **Da leggere insieme**: §13 racconta cosa è stato consegnato ondata per ondata, §14 descrive
> lo schema dati completo dell'applicazione (entità, relazioni, vincoli, migrazione a PostgreSQL).

---

## 0-bis. Stato di implementazione (aggiornato al 13/12/2026)

| Feature | Stato | Cosa è stato fatto | Prossimo passo |
| --- | --- | --- | --- |
| **MF-01** Codice robusto | ✅ | Normalizzazione (maiuscole, spazi, trattini, O→0, I/L→1), lookup pubblico con nome abbreviato, errori espliciti, alfabeto Crockford Base32 a 8 caratteri con unicità, rate limit 30/min | Migrazione dei codici storici e copy UX |
| **MF-02** Claim post-iscrizione | ✅ | `POST /api/referral/claim` (14 giorni, no auto-claim, device diverso, un claim), conferma del referrer, validazione immediata se l'invitato ha già votato, lista claim in profilo/referral | Notifica email al referrer (MF-09) |
| **MF-04** Prenotazioni attribuite | ✅ | `referral_edge_id` e `attributed_referrer_id` sul booking, `converted_at` sull'edge, fatturato per referrer, metriche per canale con conversione ≤100% | Dashboard marketing (MF-10) |
| **MF-05** Motore premi unico | ✅ | Voucher consumato al checkout (`used_on_booking_id`), scadenza 90/180 giorni con job in lettura, riscatto autenticato dalla struttura, niente doppio 20% | Cap annuale e budget per campagna |
| **MF-11** Anti-frode base | 🟡 | Rate limit su registrazione, claim, lookup, riscatto; riscatto riservato alla struttura; audit `marketingEvents` | Fingerprint server-side, OTP email, anomaly detection |
| **MF-03** Presenza | ✅ | `attributed_venue_id` sull'edge; `POST /api/referral/onsite` (QR `table_qr` del tavolo); PIN giornaliero `dailyPin(venueId)` esposto a owner/admin con `GET /api/venues/[id]/pin`; `POST /api/venues/[id]/attribution` (PIN + owner/admin, finestra **180 giorni**, auto-conferma); banner `InlineClaim` dopo il voto e blocco `TableAttribution` su `/t/[token]` | Lettura del QR tavolo con la fotocamera e notifica al referrer (MF-09) |
| **MF-06** Premio invitato | ✅ | `welcome_10_percent` emesso una sola volta alla validazione (voto/UGC/claim confermato), TTL **60 giorni**, un solo beneficio per prenotazione con **20% prioritario** | Cap premio di benvenuto per campagna (MF-07) |
| **MF-08** Kit ambassador | ✅ | `/kit`: codice a 8 caratteri, QR personale, schermo intero per il tavolo, 3 messaggi pronti con copia, WhatsApp/Telegram, card stampabile via `window.print` + foglio di stile `@media print` | Kit per struttura (multi-ambassador sul punto vendita) |
| **MF-10** Dashboard marketing | ✅ | `/marketing`: KPI (inviti, validati, prenotazioni attribuite, fatturato, conversione, K-factor), filtro per canale, funnel, serie 14 giorni, eventi di funnel senza dati personali; pannello staff PIN/attribuzione in `/dashboard` | Export CSV e confronto periodi (W2) |
| **MF-07** Codici di campagna | ✅ | 5 tipologie con codice dedicato (spettacolo `TEATR0`, festival `FESTA1`, evento ancillare `EVENT0`, esperienza cantine `CANT1N`, hotel partner `A1BERG`); `Campaign` con referrer, struttura, finestra, **budget sconti** e **cap premi**; il codice campagna vince sul codice personale e vale per iscrizione, claim e attribuzione staff; premio di benvenuto addebitato alla campagna con blocco su cap/budget (eventi `campaign_cap_reached`, `campaign_budget_exhausted`); `GET/POST /api/campaigns`, `PATCH /api/campaigns/[id]`; tabella "Per campagna" con budget bar nella dashboard e pannello di creazione in `/dashboard` | Date di campagna su misura e cap per singolo premio (W3) |
| **MF-09** Lifecycle/email | ✅ | Outbox persistente `Notification` (8 tipi: claim ricevuto/confermato, invito validato, premio di benvenuto, premio in scadenza/usato, prenotazione confermata, alert budget campagna), template italiani senza emoji, chiave di idempotenza per evento, promemoria automatico a 7 giorni dalla scadenza, preferenze opt-in per categoria, stato `queued/sent/suppressed`; `GET /api/notifications`, `PATCH /api/notifications/settings`, `POST /api/notifications/dispatch`, `POST /api/notifications/read`; centro notifiche nel profilo (`/profilo#comunicazioni`) e contatori email nella dashboard marketing | Provider email reale (SMTP/API), retry e webhook di consegna, doppio opt-in GDPR |
| **MF-12** Sperimentazione A/B | ✅ | Esperimento per campagna (`CampaignExperiment`): due varianti con copy e premio di benvenuto distinti, assegnazione **stabile per device** (hash + split 5-95%), esposizione unica per visitatore senza dati personali, metriche per variante (esposizioni, inviti, validati, prenotazioni, fatturato, premi), lift e confidenza con test a due proporzioni, pausa/ripresa, conclusione con vincitore automatico o forzato; pannello A/B in `/dashboard` e `/marketing`, landing `/invito/[code]` con variante | Blocco automatico alla significatività, segmentazione per canale/provincia, archiviazione dei risultati |
| **MF-13** Co-marketing B2B · **MF-14** Stagioni | 🗓 | Non avviate: richiedono volumi e partnership reali | Restano in roadmap W3 |

**Scostamenti rispetto al piano**: (a) la conferma del claim è in-app e dal MF-09 genera una
notifica in outbox, ma l'invio reale richiede un provider email; (b) il beneficio 20% è
**esclusivamente** il voucher consumato al checkout, quindi `bookingPrice` resta solo una stima per
la UI; (c) il rate limit è in memoria (Redis in produzione); (d) l'A/B è per campagna e a due
varianti, non sulle soglie 3/5/10 come ipotizzato nel 2025 (che restano implementate come tier
fissi).

---

## 0. Sintesi per la decisione

| Domanda | Risposta |
| --- | --- |
| L'attribuzione referral funziona? | **Sì nel caso felice**: codice → edge `pending` → validazione con voto/UGC → pesi L1/L2 → tier → premi. 174 test verdi e 36 edge nel seed (33 validati). |
| È robusta? | **No**: 4 difetti di attribuzione ad alta priorità (codice case-sensitive silenzioso, codice errato silenzioso, nessun recupero post-registrazione, prenotazioni non attribuite). |
| I premi sono congruenti? | **Parzialmente**: soglie corrette e idempotenti, ma esiste un **doppio sconto 20%** (voucher + sconto automatico), i voucher non scadono e il riscatto è **anonimo e bearer**. |
| Le conversioni in presenza sono coperte? | **No**: chi si registra dal QR del tavolo non può dichiarare chi lo ha invitato; 0 prenotazioni attribuite nel seed. |
| Cosa serve prima? | Le feature MF-01…MF-05 e la chiusura dei P0 tecnici (auth, DB, rate limit) prima di investire in acquisizione. |

**North star proposta**: *prenotazioni attribuite a un referral ogni 1.000 inviti validati*
(oggi non misurabile: 0 su 3 prenotazioni nel seed).

---

## 1. Come funziona oggi (verifica puntuale)

### 1.1 Flusso attuale

```
Inviter                         Invitee                          Piattaforma
  │  /referral → codice VOTANT     │                                  │
  │──── link /invito/VOTANT ──────▶│                                  │
  │                                │ /iscriviti?ref=VOTANT (prefill)  │
  │                                │──── POST /api/auth/register ────▶│ edge
  │                                │      { referral_code }           │ pending,
  │                                │                                  │ token HMAC
  │                                │ vota / pubblica variante         │
  │                                │────────────── voto ─────────────▶│ edge validated
  │                                │                                  │ impact_weight 1 (L1) / 0.5 (L2)
  │◀── tier + voucher + badge ─────┼──────────────────────────────────│ soglie 1 / 5 / 10 / ≥3 L2 o VIP
```

### 1.2 Meccanismi esistenti e giudizio

| Meccanismo | Dove | Funziona | Note |
| --- | --- | --- | --- |
| Codice personale generato all'iscrizione | `newReferralCode()` — `domain.ts:47` | ✅ | 8 hex maiuscoli, **nessun controllo di collisione** |
| Inserimento manuale del codice da parte dell'invitato | `/iscriviti` campo “Codice referral” | ✅ | Precompilato da `?ref=`, editabile |
| Link/landing invito con OG | `/invito/[code]` | ✅ | Lookup case-insensitive **solo qui** |
| Attribuzione a 2 livelli calcolata dinamicamente | `computeReferralStats` | ✅ | L2 conta solo se il nodo L1 è validato |
| Validazione su voto, UGC, invito VIP | `markReferralValidated` | ✅ | Idempotente, con `validation_source` e timestamp |
| Pesi di impatto | `impact_weight` 1 / 0.5 | ✅ | Non usati per i premi (solo leaderboard 10/15/25) |
| Soglie tier → premi | `evaluateTier`, `vouchersForTier` | ✅ | Idempotenti per tipo (un 20% e un pernottamento per utente) |
| Anti auto-referral | `canRefer` | ⚠️ | Blocca solo `referrer == referred` |
| Anti-sybil | `deviceAccountCount` max 3 | ⚠️ | Basato su header client (`X-Device-Id`) |
| Audit trail | `validated_at`, `validation_source`, token | ✅ | Completo e ispezionabile |
| Attribuzione della prenotazione | — | ❌ | `ExperienceBooking` non ha referrer |
| Attribuzione in presenza | — | ❌ | QR tavolo non chiede chi ha invitato |
| Recupero attribuzione post-iscrizione | — | ❌ | Nessun flusso di claim |

### 1.3 Prove eseguite (13/12/2026)

| # | Prova | Esito |
| --- | --- | --- |
| A1 | Registrazione con codice minuscolo `votant` | Registrazione **201**, edge **assente**, nessun avviso |
| A2 | Registrazione con codice inesistente `ZZZZZZZZ` | Registrazione **201**, edge **assente**, nessun avviso |
| A3 | Registrazione con `VOTANT` | Edge creato `pending`, token firmato presente |
| A4 | Riscatto voucher 20% altrui **senza autenticazione** | **200**, voucher `redeemed` |
| A5 | Secondo riscatto dello stesso voucher | 409 (atomicità corretta) |
| A6 | Ambasciatore: voucher 20% `issued` + sconto automatico | Prenotazione €180 → **€144** (sconto 20%), voucher intatto → **doppio beneficio potenziale** |
| A7 | Voucher con scadenza | 5 voucher nel seed, **0 con `expires_at`** (campo assente dal tipo) |
| A8 | Codici in uso | 43 codici di lunghezza **4, 5, 6** (seed) vs **8** generati: formato incoerente |
| A9 | Prenotazioni attribuite | **0 su 3** |

---

## 2. Criticità di attribuzione (ordinamento per impatto marketing)

| ID | Criticità | Severità | Evidenza | Conseguenza |
| --- | --- | --- | --- | --- |
| **F1** | Il codice è confrontato **case-sensitive** (`u.referral_code === input.referralCode`) mentre la landing è case-insensitive | Alta | `service.ts:270`; prova A1 | Chi digita `votant` perde l'attribuzione **in silenzio**: referral perso, premi non assegnati, dati falsati |
| **F2** | Codice inesistente o errato: registrazione riuscita, nessun edge, **nessun messaggio** | Alta | `service.ts:269-287`; prova A2 | Errori di battitura e codici scaduti diventano invisibili; il supporto non può correggere |
| **F3** | Nessun **recupero post-iscrizione**: chi si registra senza codice non è più attribuibile | Alta | assenza di endpoint/flusso | Nelle conversioni in presenza l'ordine è spesso *prima l'account, poi l'invito*: attribuzione persa |
| **F4** | Le **prenotazioni non sono attribuite** al referral | Alta | `ExperienceBooking` senza referrer; prova A9 | Impossibile misurare il ROI del programma: si premia il voto, non la conversione economica |
| **F5** | Codici corti e parlati (4–6 caratteri nel seed) e senza controllo di collisione; alfabeto hex confondibile (0/O, 1/I) | Media | prova A8; `newReferralCode` | Codici indovinabili (furto di attribuzione), errori di dettatura al telefono |
| **F6** | Nessun codice **per canale/campagna**: esiste un solo codice personale permanente | Alta (marketing) | modello `User.referral_code` | Non si distingue passaparola, evento, stampa, tavolo: nessun apprendimento sui canali |
| **F7** | Inviti `pending` senza scadenza né promemoria | Media | `status: pending` senza `expires_at` | Pipeline sporca, K-factor gonfiato da inviti mai attivati |
| **F8** | Il referrer vede nome e ruolo degli invitati; l'invitato non vede chi lo ha invitato né lo stato | Media | `/referral/me` → `tree` | Relazione opaca per l'invitato: minor reciprocità e minor conversione |
| **F9** | Anti-sybil su header client | Alta (tecnica) | `deviceAccountCount` | Fabbricazione di invitati (vedi `REVISIONE_PRODUZIONE.md` P1-1) |
| **F10** | Un voto vale come “conversione” al pari di un acquisto | Media | `markReferralValidated('vote')` | Incentivi allineati al coinvolgimento, non al fatturato |

---

## 3. Premi: congruità, assegnazione, sostenibilità

### 3.1 Albero premi attuale

| Livello | Soglia | Premio | Assegnazione | Scadenza |
| --- | --- | --- | --- | --- |
| L1 Votante Attivo | 1 voto validato | Badge + link referral | Immediata al primo voto | — |
| L2 Ambasciatore | 5 amici **validati** (L1) | Voucher **sconto 20%** QR monouso | Alla soglia, idempotente | **nessuna** |
| L3 Mecenate | 10 amici validati | **Pernottamento gratuito** (1 notte × 2), circuito | Alla soglia, idempotente | **nessuna** |
| L4 Carismatico | ≥3 amici L2 **o** 1 VIP/Chef in rete | Badge, Hall of Fame, accesso eventi (`vip_guest`) | Al raggiungimento | — |

### 3.2 Congruenza: cosa funziona e cosa no

**Funziona**
- Il premio è legato ad azioni **validated** (voto/UGC), non alla semplice iscrizione: i tier non si comprano.
- Emissione idempotente per tipo: niente doppioni dopo refresh o rivalutazioni.
- Il voucher 20% è legato alla struttura della ricetta votata (fallback circuito), coerente con il funnel.
- Il QR è firmato e il riscatto è atomico (doppio uso bloccato).
- Carismatico → accredito `vip_guest` sugli eventi: il premio è *esperienziale*, coerente con la promessa.

**Non funziona**
| ID | Problema | Severità | Evidenza | Correzione proposta |
| --- | --- | --- | --- | --- |
| **P1** | **Doppio sconto 20%**: voucher emesso + sconto automatico al checkout (`hasPrizeDiscount`). Il voucher non viene consumato | Alta | prova A6 (€180 → €144 con voucher ancora `issued`) | Un solo premio, monouso: al checkout si consuma il voucher (o lo sconto annulla il voucher) |
| **P2** | **Riscatto non autenticato e bearer**: chiunque abbia il token riscatta, senza essere la struttura | Alta | `POST /api/vouchers/redeem` senza auth; prova A4 (200 su voucher altrui) | Autenticazione struttura + verifica `venue_id` + audit + conferma a due passi |
| **P3** | **Nessuna scadenza** dei premi: passivo aperto a tempo indeterminato | Media | 0 voucher con `expires_at`; stato `expired` mai impostato | `expires_at` (90 gg sconto, 180 gg pernottamento) + job di scadenza |
| **P4** | **Premio solo al referrer**: l'invitato non riceve nulla all'iscrizione | Media | flusso attuale | Premio di benvenuto all'invitato (es. €5 o 10% sulla prima esperienza) sbloccato al primo voto |
| **P5** | **Pernottamento “nel circuito”** senza struttura pre-assegnata: costo non governato | Media | `venue_id: null` | Assegnazione a una struttura partner con budget e cap mensile |
| **P6** | Premio non collegato alla **prenotazione**: chi invita 10 amici che non prenotano ha lo stesso premio di chi genera fatturato | Alta (strategia) | F4 | Premio “convertito” separato (es. credito sul fatturato attribuito) |
| **P7** | Nessun **cap** economico per utente/periodo | Bassa | — | Cap per tipo/anno e budget di campagna |

### 3.3 Coerenza economica dei premi (stima)

| Premio | Costo unitario | Fatturato necessario per break-even (margine 35%) | Rischio |
| --- | --- | --- | --- |
| Sconto 20% su esperienza €45–180 | €9–36 (margine eroso) | 1 prenotazione | Basso se monouso |
| Pernottamento 1 notte × 2 | €80–140 | ~€250–400 di esperienze/consumi | Alto senza vincolo di struttura |
| Accesso evento VIP | €25–40 | ~1 evento | Basso |

Senza l'attribuzione delle prenotazioni (F4) **non è possibile verificare** questa tabella: è il motivo
per cui MF-04 è prioritaria prima di aumentare i premi.

---

## 4. Conversioni in presenza: perché oggi si perdono

Scenario reale: l'ambassador è al tavolo con due amici in una struttura aderente; il cliente
scansiona il QR del tavolo, si iscrive, vota. **Nessuno chiede chi lo ha invitato.**
Risultato: voto registrato per la struttura, referral perso per l'ambassador.

Quattro meccaniche proposte (da scegliere in fase di implementazione, non mutuamente esclusive):

| Meccanica | Come funziona | Pro | Contro |
| --- | --- | --- | --- |
| **M-A Codice parlato** (già possibile, da rendere robusto) | L'ambassador dice il codice, l'invitato lo digita in `/iscriviti` | Zero hardware, funziona ovunque | Errori di dettatura, serve F1/F2/F5 |
| **M-B QR personale mostrato** | L'ambassador apre `/referral` e fa scansionare il proprio QR (`/invito/CODE`) | Attribuzione perfetta, nessun errore | Serve schermo e rete; non funziona se l'invitato è già registrato |
| **M-C Attribuzione al tavolo (staff-assisted)** | Il tavolo ha un QR “chi ti ha invitato?” che apre una pagina con codice + PIN temporaneo esposto dalla struttura | Funziona anche a iscrizione già fatta; misura il canale “in presenza” | Richiede consenso e controllo frode; il personale deve essere formato |
| **M-D Claim post-visita** | Dopo il voto, banner “Sei stato invitato da qualcuno?” con finestra di 14 giorni e conferma del referrer | Recupera F3 senza attrito all'ingresso | Rischio di appropriazione: serve una conferma e un limite |

**Regola d'oro proposta**: *un solo referrer per utente, una sola finestra di claim, nessuna
sovrascrittura*. Il claim in presenza è ammesso **solo se** l'utente non ha già un referrer e
se il referrer conferma (o se il codice è verificato dalla struttura).

---

## 5. Modello di attribuzione target (specifica funzionale)

1. **Unicità**: ogni utente ha al massimo un edge di attribuzione (L1) e al massimo un genitore L2.
2. **Primo contatto valido**: il codice inserito in iscrizione vince; nessun overriding successivo.
3. **Claim ammesso** entro 14 giorni dall'iscrizione se l'utente non è attribuito, con:
   codice corretto, referrer != utente, dispositivi diversi (hash), conferma del referrer, max 1 claim.
4. **Codici**: alfabeto Crockford Base32 senza caratteri ambigui (no 0/O, 1/I/L), 8 caratteri,
   normalizzazione maiuscola + rimozione spazi/trattini, verifica unicità, rate limit sul lookup.
5. **Validazione** (invariata): voto o UGC; l'accettazione di invito VIP resta l'eccezione documentata.
6. **Conversione**: la prenotazione con importo > 0 attribuisce un `converted_at` all'edge e
   alimenta il fatturato attribuito (non cambia il tier, cambia la misura).
7. **Canali**: ogni codice ha `type` (personal/campaign/venue/table) e `channel` (whatsapp, instagram,
   stampa, evento, tavolo, staff), così il K-factor è leggibile per canale.
8. **Scadenze**: edge `pending` scade a 30 giorni; voucher a 90/180 giorni; claim a 14 giorni.
9. **Privacy**: l'invitato vede “Invitato da Luca M.” (nome abbreviato) e lo stato; il referrer vede
   l'invitato solo come nome abbreviato + stato (già oggi), mai email.

### Matrice dei casi

| Caso | Attribuzione | Note |
| --- | --- | --- |
| Registrazione con codice valido | L1 immediata, `pending` | Validazione al primo voto/UGC |
| Codice errato o inesistente | Iscrizione ok + **errore esplicito** + possibilità di correggere | Nuovo: niente silenzio |
| Codice digitato in minuscolo | Normalizzato, attribuito | Nuovo |
| Iscritto senza codice, poi claim entro 14 gg | L1 con `method: claim` + conferma referrer | Nuovo |
| Già attribuito, secondo codice | Rifiutato con spiegazione | Unicità |
| Auto-claim (proprio codice / stesso device) | Rifiutato e registrato nell'audit | Anti-frode |
| Prenotazione dopo validazione | `converted_at` sull'edge, fatturato attribuito | Nuovo |
| Invito VIP accettato | Validazione `vip_invite` (eccezione documentata) | Invariato |

---

## 6. Piano marketing_feature

Priorità: **Now** = prima o insieme al piano di implementazione · **Next** = 0–8 settimane dopo il go-live tecnico · **Later** = 2–6 mesi.
Sforzo: S ≤ 3 giorni · M ≤ 2 settimane · L > 2 settimane.

| ID | Feature | Priorità | Obiettivo / ipotesi | Meccanica | KPI | Accettazione | Sforzo |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **MF-01** | Codice invito robusto | Now | Azzerare le attribuzioni perse per errori umani | Normalizzazione, lookup con conferma del referrer (“Invitato da …?”), errori espliciti, alfabeto Crockford, unicità, rate limit | % iscrizioni con edge / iscrizioni con codice | Codice minuscolo e con spazi attribuisce; codice errato mostra errore e non blocca l'iscrizione | S |
| **MF-02** | Claim post-iscrizione | Now | Recuperare F3 senza attrito | Pagina “chi ti ha invitato?” con finestra 14 gg, conferma referrer, 1 solo claim | Claim riusciti / iscritti non attribuiti | Claim valido entro 14 gg; secondo claim rifiutato; auto-claim bloccato | M |
| **MF-03** | Attribuzione in presenza | Now | Catturare i referral nati al tavolo/evento | QR personale (M-B) + codice al tavolo (M-C) + staff-assisted con PIN + banner post-voto (M-D) | % edge con `channel=onsite` | Un iscritto al tavolo può attribuire entro la visita; audit del metodo | M |
| **MF-04** | Prenotazioni attribuite | Now | Misurare il ROI reale | `referral_edge_id` su `ExperienceBooking`, `converted_at`, fatturato attribuito per referrer/canale | € attribuiti / referrer; conversione edge→booking | Prenotazioni del seed attribuite; dashboard per canale | M |
| **MF-05** | Motore premi unificato | Now | Eliminare il doppio 20% e governare il passivo | Un solo premio monouso applicato al checkout con consumo del voucher, scadenza, cap | Costo premi / fatturato; % premi scaduti | Impossibile ottenere 40%; voucher consumato alla prenotazione; scadenza attiva | M |
| **MF-06** | Premio di benvenuto all'invitato | Next | Alzare la conversione dell'invitato | Credito/sconto sbloccato al primo voto o alla prima prenotazione | Attivazione invitati (+%) | Invitato riceve premio una volta sola | S |
| **MF-07** | Codici multicanale e campagne | Next | Capire quali canali portano conversioni | `ReferralCode {type, channel, campaign, expires_at}`, QR/codici per campagna, UTM | K-factor per canale, CAC | Report per canale con ≥2 codici attivi | M |
| **MF-08** | Kit ambassador | Next | Rendere facile invitare (specie di persona) | Card PDF stampabile, QR, messaggi pronti WhatsApp/IG, “mostra il codice” a schermo intero | Inviti per ambassador | Kit scaricabile dal profilo e usabile offline | S |
| **MF-09** | Lifecycle e promemoria | Next | Recuperare pending e premi non usati | Email/push: promemoria voto, scadenza premio, win-back, NPS | Pending→validated (+%), redemption (+%) | Sequenza attiva su coorte | M |
| **MF-10** | Dashboard marketing | Next | Un'unica vista decisionale | Funnel invito→iscrizione→validazione→prenotazione, K-factor, LTV, top referrer, redemption | — | Dashboard con 5 KPI e filtro canale | M |
| **MF-11** | Anti-frode referral | Now | Proteggere budget premi | Fingerprint device, OTP, cap per device/IP, anomaly detection, audit dei claim | Frode intercettata / tentativi | 100% dei claim con audit; account multipli bloccati | M |
| **MF-12** | Sperimentazione premi | Next ✅ | Ottimizzare copy e valore del premio | A/B per campagna su copy della landing e premio di benvenuto, assegnazione stabile per device, metriche per variante, confidenza e vincitore | Incremento conversione per variante | Esperimento con assegnazione stabile | M |
| **MF-13** | Co-marketing B2B | Later | Portare le strutture nel programma | Pacchetti “porta un amico” per struttura, visibilità premio, materiali | Prenotazioni per struttura / campagna | 3 strutture pilota | L |
| **MF-14** | Gamification a stagioni | Later | Sostenere la retention | Leaderboard stagionali, sfide di variazione come leva referral, badge | Referral per stagione, retention | Stagione con classifica e premi | L |

### 6.1 Dettaglio delle 5 feature “Now”

**MF-01 — Codice invito robusto**
- Normalizzazione `trim().toUpperCase()` + rimozione di spazi e `-`; confronto su codice normalizzato.
- Endpoint `GET /api/referral/code/:code` → `{ valid, referrer: "Luca M.", tier }` per la conferma in iscrizione.
- Errori espliciti: “Codice non valido: controlla le 8 lettere” senza bloccare la registrazione, con opzione “inserisci più tardi”.
- Generazione con alfabeto Crockford Base32, 8 caratteri, retry su collisione; migrazione dei codici seed.
- Rate limit 10 lookup/minuto per IP.

**MF-02 — Claim post-iscrizione**
- `POST /api/referral/claim { code }`: ammesso solo se `referralEdges` senza edge per l'utente,
  entro 14 giorni da `created_at`, device diverso dal referrer, non auto-referral.
- Notifica al referrer con conferma entro 7 giorni (altrimenti il claim resta `pending` e non conta).
- `ReferralEdge.method: 'link' | 'manual' | 'claim' | 'staff'`.

**MF-03 — Attribuzione in presenza**
- QR personale già esistente: aggiungere modalità “mostra a schermo intero” e fallback codice.
- Tavolo: QR `/t/<token>` arricchito con “Chi ti ha invitato?” (facoltativo, non blocca il voto).
- Staff: la struttura inserisce il codice dell'invitato dalla dashboard con PIN giornaliero;
  audit con operatore, ora e tavolo.
- Post-voto: banner “Sei stato invitato? Inserisci il codice” (max 14 giorni, regole MF-02).

**MF-04 — Prenotazioni attribuite**
- `ExperienceBooking.referral_edge_id` (nullable) e `attributed_referrer_id` denormalizzato.
- Al booking: risolvi l'edge L1 validato dell'utente → `converted_at`, importo attribuito.
- Metriche: fatturato attribuito per referrer, per canale, per codice; conversione edge→booking.
- Nessun cambio di tier (i premi restano sul coinvolgimento, il fatturato è misura).

**MF-05 — Motore premi unificato**
- Il checkout applica **un solo** beneficio: se esiste voucher 20% `issued` non scaduto e la prenotazione
  è idonea, lo consuma (`used_on_booking_id`); altrimenti applica lo sconto tier **solo** per i livelli
  senza voucher residuo.
- `expires_at` e job di scadenza; cap annuale per utente; budget per campagna.
- Riscatto in struttura: autenticazione della venue, `venue_id` verificato, audit, conferma a due passi.

---

## 7. Roadmap

| Ondata | Contenuto | Dipendenze | Esito atteso |
| --- | --- | --- | --- |
| **W0 — con il piano di implementazione** ✅ | MF-01, MF-02, MF-04, MF-05 (parte checkout), MF-11 (base) + P0 tecnici di `REVISIONE_PRODUZIONE.md` | Auth reale, Postgres, rate limit, eventi | Attribuzione corretta e misurabile, premi sotto controllo |
| **W1 — 0–8 settimane dal go-live** ✅ | MF-03, MF-05 (riscatto), MF-06, MF-08, MF-10 | W0 | Conversioni in presenza catturate, dashboard marketing |
| **W2 — 2–4 mesi** | MF-07 ✅, MF-09 ✅, MF-11 (avanzato) | W1, email transazionali | K-factor per campagna, lifecycle attivo |
| **W3 — 4–6 mesi** | MF-12 ✅, MF-13, MF-14 | W2, volumi sufficienti | Ottimizzazione e scala B2B |

**Regola di sequenziamento**: nessuna campagna a pagamento prima di W0 completata; nessun aumento
del valore dei premi prima che MF-04 renda misurabile il ROI.

> **Nota di modello (dopo W2)**: campagne e metriche sono aree dell'organizzazione. L'accesso
> segue il modello delle appartenenze (`owner`, `manager`, `staff`): dashboard marketing solo
> admin, campagne solo per le strutture gestite, dati personali esclusi dai payload.
> Dettaglio in `STATO_IMPLEMENTAZIONE.md` §4-septies.
>
> **Nota A/B (dopo W3, MF-12)**: l'esperimento vive sulla campagna, non su una copia. Copy e
> premio della variante sono gli stessi che l'invitato vede e riceve; l'assegnazione usa il
> device come chiave stabile e le metriche sono calcolate sugli inviti attribuiti alla variante,
> con confidenza a due proporzioni. Un esperimento concluso non si riapre: se ne avvia uno nuovo.
> Dettaglio in `STATO_IMPLEMENTAZIONE.md` §4-octies.

---

## 8. Metriche e modello di misura

| KPI | Definizione | Oggi | Target 6 mesi |
| --- | --- | --- | --- |
| Inviti emessi | link/QR/codici condivisi | non tracciato | baseline + 20%/mese |
| Tasso di iscrizione da invito | edge / inviti emessi | non tracciato | ≥ 25% |
| Tasso di validazione | validated / edge creati | 32/34 nel seed (94%) | ≥ 60% su coorti reali |
| **K-factor validato** | inviti validati per utente | non calcolato | ≥ 0,4 |
| **Conversione edge → prenotazione** | booking attribuiti / edge validati | **0** | ≥ 15% |
| Fatturato attribuito | € prenotazioni con edge | **0** | 30% del fatturato esperienze |
| Costo premi / fatturato attribuito | valore premi / € attribuiti | non calcolabile | ≤ 12% |
| Frode intercettata | claim/edge bloccati / tentativi | 0 (nessun controllo) | 100% con audit |

Eventi da tracciare (schema minimo, con `user_id`, `code`, `channel`, `ts`, `session_id`):
`invite_created`, `invite_opened`, `register_with_code`, `code_invalid`, `claim_submitted`,
`referral_validated`, `tier_unlocked`, `voucher_issued`, `voucher_redeemed`, `booking_created`,
`booking_attributed`, `onsite_attribution`.

Nota: gli eventi richiedono la persistenza transazionale (W0) per non perdere dati su redeploy.

---

## 9. Anti-frode e conformità

| Controllo | Stato | Azione |
| --- | --- | --- |
| Auto-referral | ✅ bloccato | estendere a device/IP condivisi |
| Multi-account per device | ⚠️ header client | fingerprint server-side, OTP email |
| Claim | ❌ assente | finestra + conferma referrer + audit |
| Riscatto voucher | ❌ anonimo | auth struttura + verifica venue + audit |
| Cap premi | ❌ assente | cap per utente/anno e budget campagna |
| Consenso al referral | ❌ assente | informativa e base giuridica (l'invitato è un terzo) |
| Visibilità dati tra utenti | parziale | solo nome abbreviato e stato, mai email |

Adempimenti da collegare al piano legale del concorso (regolamento, deposito, fiscalità premi):
le soglie e i premi qui descritti vanno approvati **prima** della pubblicazione del regolamento.

---

## 10. Rischi e decisioni aperte

| # | Decisione | Opzioni | Raccomandazione |
| --- | --- | --- | --- |
| D1 | Attribuzione a vita o con finestra? | (a) permanente, (b) 12 mesi | (b): 12 mesi, rinnovo su nuova conversione |
| D2 | Premio all'invitato o solo al referrer? | (a) solo referrer, (b) double-sided | (b) con valore basso (€5/10%) |
| D3 | Voto o prenotazione come “conversione”? | (a) voto, (b) prenotazione | Entrambe, con pesi diversi: voto = validazione, prenotazione = conversione |
| D4 | Claim in presenza: chi conferma? | (a) referrer, (b) struttura, (c) entrambi | (c) con audit |
| D5 | Voucher circuito o struttura | (a) circuito, (b) struttura pre-assegnata | (b) per il pernottamento, (a) per lo sconto |

---

## 11. Cosa non cambiare

- Validazione del referral **solo dopo** un'azione reale (voto/UGC): è la difesa più efficace contro i premi facili.
- Due livelli con pesi 1 / 0,5: semplici da spiegare e coerenti con la SKILL.
- Idempotenza di tier, badge e voucher: nessun doppio premio su refresh.
- Firma HMAC e atomicità del riscatto: corrette, da mantenere (con auth in più).
- Attribuzione unica per utente: evita contestazioni e rende leggibili i KPI.

---

## 12. Collegamento al piano di implementazione

Il piano di implementazione dovrà accogliere, in quest'ordine:

1. ~~**P0 tecnici** (`REVISIONE_PRODUZIONE.md`): auth reale, chiusura `/api/auth/users`, segreto, Postgres + migrazioni, rate limit, zod universale.~~ → **parziale**: chiusi `/api/auth/users`, rate limit sulle rotte di attribuzione, riscatto autenticato. Restano auth reale, segreto, Postgres.
2. ~~**MF-01 / MF-02 / MF-11 base**~~ → **fatte** (MF-11 base).
3. ~~**MF-04**~~ → **fatta**.
4. ~~**MF-05**~~ → **fatta**.
5. ~~**MF-03 / MF-10**~~ → **fatte** (presenza con PIN e dashboard marketing).
6. ~~**MF-06, MF-07, MF-08, MF-09**~~ → **fatte**; ~~**MF-12**~~ → **fatta** (A/B).
7. **MF-13 (co-marketing B2B)** e **MF-14 (stagioni)**: non avviate, richiedono partnership e volumi reali.
8. **P0 residui**: autenticazione reale, `PLATFORM_SECRET`, PostgreSQL transazionale, PSP —
   dettaglio e prove in `REVISIONE_PRODUZIONE.md`.

Le feature di questo piano **non richiedono** modifiche alla SKILL: la implementano
(§4.1–§4.3) con le regole di attribuzione e congruenza qui esplicitate.

---

## 13. Cosa è stato fatto finora (W0 → MF-12)

Stato al **13 dicembre 2026**, commit `363c81b`. Il piano non è più un elenco di ipotesi:
le feature "Now" e "Next" sono implementate e verificate; restano fuori B2B e stagioni.

| Ondata | Obiettivo | Cosa è stato consegnato | Prove | Commit |
| --- | --- | --- | --- | --- |
| **W0** | Attribuzione e premi sotto controllo | Codici robusti (Crockford 8 caratteri, normalizzazione, lookup pubblico), claim entro 14 giorni con conferma del referrer, prenotazioni attribuite (`referral_edge_id`, `converted_at`), premio unico consumato al checkout con scadenza 90/180 giorni, rate limit di base, eventi di funnel | test `referral`/`marketing`; prove curl su claim, riscatto, attribuzione | `7ffed93` |
| **W1** | Presenza, premio invitato, kit, dashboard | Attribuzione in presenza (QR tavolo, codice al personale, PIN giornaliero, finestra 180 giorni), premio di benvenuto 10% con TTL 60 giorni e priorità del 20%, kit ambassador `/kit`, dashboard `/marketing`, chiusura del P0 del selettore demo (`DEMO_MODE=0`) | test `wave1`; prove live su PIN, attribuzione, kit | `d026a60` |
| **W2 / MF-07** | Campagne con codice dedicato | 5 tipologie, codice unico anche rispetto ai codici invito, finestra, budget sconti e cap premi, premio addebitato alla campagna con blocco a esaurimento, tabella campagne con barra di budget, pannello di creazione in dashboard | test `wave2`; prove curl su cap e budget | `3f0c777` |
| **W3 / MF-09** | Lifecycle ed email | Outbox persistente con 8 comunicazioni italiane, idempotenza per evento, preferenze per categoria, promemoria a 7 giorni, centro notifiche nel profilo, contatori in dashboard | test `wave3`; prove live su coda, invio, opt-out | `1e18232` |
| **MF-10** | Modello admin/utenti e aree riservate | `VenueMembership` (`owner`/`manager`/`staff`), `src/lib/authz.ts`, payload `publicUser`, email mascherata, rotte serrate, `/api/auth/me`, `/api/admin/overview`, `venues?mine=1`, pannelli di accesso | test `authz`; prove 401/403/200 per ruolo | `1e77269` |
| **MF-12** | Sperimentazione A/B | Esperimento per campagna con assegnazione stabile, copy e premio per variante, metriche per variante, lift e confidenza, pausa/conclusione con vincitore, pannello in dashboard e marketing, landing campagna con variante | test `experiment` (15); prove live su assegnazione, premio 20% e sconto | `b413c03` |
| **Trasversale** | Qualità e documentazione | Schema versionato (10) con backup prima del reset, 174 test su 12 file, typecheck e build verdi, documenti allineati (`STATO_IMPLEMENTAZIONE`, `REVISIONE_PRODUZIONE`, README) | `npm test`, `npm run build` | `363c81b` |

### 13.1 Numeri al 13/12/2026

| Indicatore | Valore |
| --- | --- |
| Requisiti SKILL coperti | 42 implementati, 9 parziali, 0 mancanti su 51 (**91% ponderato**) |
| Test automatici | **174** verdi su 12 file |
| Rotte API | **56**, di cui **10** con rate limit |
| Collezioni in `DbState` | **24** + `counters` + `schema_version` |
| Documenti nel seed | **521** fra collezioni e contatori (45 utenti, 36 edge, 277 voti, 5 campagne, 7 voucher, 24 ingredienti storici) |
| Production readiness | **≈4/10** (era 3,5), gate di go-live **1/12** |

### 13.2 Cosa resta

| Priorità | Cosa | Dove |
| --- | --- | --- |
| Alta | Autenticazione reale al posto dell'header `X-User-Id`, segreto HMAC obbligatorio, PostgreSQL transazionale, PSP con webhook | `REVISIONE_PRODUZIONE.md` §3 |
| Alta | MF-11 avanzato: OTP email, fingerprint server-side, rate limit distribuito | §9 |
| Media | Provider email reale (retry, webhook, unsubscribe), export CSV della dashboard, lettura del QR tavolo con la fotocamera | §6, §7 |
| Media | Blocco automatico degli esperimenti alla significatività e archiviazione dei risultati | §14.4, MF-12 |
| Bassa | MF-13 co-marketing B2B, MF-14 gamification a stagioni | §6, §7 |

---

## 14. Schema dati dell'applicazione

Lo schema è definito in **`src/lib/types.ts`** (`DbState` e le entità), popolato da **`src/lib/seed.ts`**
(`SCHEMA_VERSION = 10`) e persistito da **`src/lib/store.ts`**. Le regole che lo tengono coerente
vivono in **`src/lib/service.ts`**, **`src/lib/domain.ts`**, **`src/lib/experiment.ts`**,
**`src/lib/authz.ts`**. In produzione lo stesso schema è la base delle tabelle PostgreSQL (§14.7).

### 14.1 Principi

- **Documento unico versionato**: `DbState` è un oggetto con **24 collezioni**, `counters` e
  `schema_version`. Cambio di versione ⇒ backup `data/db.json.bak-<timestamp>` e reset dal seed.
- **Identificatori prefissati** (`newId('u'|'v'|'r'|'edge'|'cmp'|'vou'|'exp'|'badge'|'bk'|'acc'|'ch'|'ugc'|'evt'|'ntf')`):
  il tipo dell'entità si legge dall'id, utile in demo e nei log.
- **Date ISO 8601 UTC** su tutti i campi temporali; gli intervalli si confrontano come stringhe.
- **Importi in euro, tipo numerico** (`amount_eur`, `budget_eur`, `discount_eur`): in produzione
  vanno in centesimi interi (§14.7).
- **Enum chiusi**: ruoli, tier, tipologie di campagna, stati di edge/voucher/accredito/notifica,
  metriche degli esperimenti. Niente stringhe libere dove lo stato guida il comportamento.
- **Nessuna cancellazione**: edge, voucher, accrediti e notifiche cambiano stato (audit trail).
- **Relazioni per id** (nessuna join in demo): `*_id` verso `users`, `venues`, `recipes`,
  `campaigns`, `referralEdges`, `experienceBookings`.

### 14.2 Diagramma delle relazioni

```
User ──1:N──> ReferralEdge.referrer_id
User ──1:N──> ReferralEdge.referred_id        ReferralEdge ──N:1──> Campaign
User ──1:N──> RewardVoucher                    Campaign ──1:1──> CampaignExperiment (incorporato)
User ──1:N──> Badge                            Campaign ──N:1──> User (referrer)
User ──N:N──> Venue  (VenueMembership)         Campaign ──N:0..1──> Venue
User ──1:N──> Notification                     RewardVoucher ──N:0..1──> Campaign
User ──1:1──> NotificationSettings             RewardVoucher ──N:1──> User
Venue ──1:N──> Recipe                          Recipe ──1:N──> Vote
Venue ──1:N──> TableQr                         Recipe ──1:N──> UgcVariation
Venue ──1:N──> TourismExperience               VariationChallenge ──1:N──> UgcVariation
TourismExperience ──1:N──> ExperienceBooking   ExperienceBooking ──1:1──> EventAccreditation
ExperienceBooking ──N:0..1──> ReferralEdge     Recipe ──1:N──> TechnicalEvaluation
```

### 14.3 Catalogo delle entità

Volumi = seed demo del 13/12/2026.

#### Identità, strutture e accessi

| Entità (seed) | Campi principali | Relazioni | Vincoli |
| --- | --- | --- | --- |
| **User** (45) | `id`, `name`, `email`, `role` (8 valori), `referral_code`, `xp_points`, `status_tier`, `device_id`, `email_verified`, `created_at` | è referrer/invitato degli edge, titolare di voucher, badge, notifiche; membro di strutture | email e codice univoci; codice 8 caratteri Crockford; max 3 account per `device_id` |
| **Venue** (6) | `id`, `owner_user_id`, `name`, `type`, `province`, `town`, `visibility_score`, `description` | ricette, esperienze, QR tavolo, campagne, appartenenze | provincia tra le 5 marchigiane; `visibility_score` 0-100 |
| **VenueMembership** (8) | `id`, `user_id`, `venue_id`, `role` (`owner`/`manager`/`staff`), `granted_at` | unisce utenti e strutture ed è la fonte dei permessi | una sola appartenenza per coppia utente-struttura |
| **VipInvitation** (1) | `id`, `sender_id`, `sender_kind`, `invitee_email`, `invitee_name`, `target_role`, `invite_token`, `status`, `venue_id`, `created_at` | invito nominativo verso Opinion Leader / Chef pro / critico | token firmato; stato `pending` → `accepted` |

#### Catalogo, concorso e contenuti

| Entità (seed) | Campi principali | Relazioni | Vincoli |
| --- | --- | --- | --- |
| **Recipe** (12) | `id`, `venue_id`, `title`, `province_origin`, `origin_town`, `mode` (`contest`/`menu_lab`), `story`, `ingredients[]`, `techniques[]`, `allergens[]`, `fuori_menu[]` | struttura proprietaria, voti, varianti, valutazioni | solo la struttura proprietaria crea le proprie ricette; almeno un ingrediente con produttore |
| **Vote** (277) | `id`, `user_id`, `recipe_id`, `device_id`, `created_at` | utente, ricetta | un voto per utente e ricetta |
| **UgcVariation** (3) | `id`, `base_recipe_id`, `author_user_id`, `title`, `modified_ingredients[]`, `modified_techniques[]`, `tasting_notes`, `media_urls[]`, `adopted_by_venue`, `challenge_id`, `likes`, `created_at` | ricetta base, autore, sfida | si partecipa solo a sfide aperte sulla ricetta corretta |
| **VariationChallenge** (3) | `id`, `venue_id`, `recipe_id`, `title`, `brief`, `status` (`open`/`closed`), `deadline`, `winner_ugc_id`, `created_at` | struttura, ricetta, varianti | una sola sfida aperta per ricetta; solo la struttura la chiude |
| **TechnicalEvaluation** (3) | `id`, `recipe_id`, `evaluator_id`, `criteria{territorial, raw_materials, technique, balance, innovation}`, `weighted_score`, `note`, `created_at` | ricetta, valutatore | pesi 25/25/20/15/15; valutatore accreditato |
| **TimelineIngredient** (24) | `id`, `name`, `producer`, `certification`, `province`, `periodStart`, `periodEnd`, `rarity`, `note` | nessuna (catalogo storico) | `rarity` 1-3; anni 1900-2026 |

#### Referral, campagne e premi

| Entità (seed) | Campi principali | Relazioni | Vincoli |
| --- | --- | --- | --- |
| **ReferralEdge** (36) | `id`, `referrer_id`, `referred_id`, `depth_level` (1/2), `invited_role`, `status` (`pending`/`validated`), `impact_weight`, `token`, `created_at`, `validated_at`, `validation_source`, `method`, `claim_confirmed_at/by`, `converted_at`, `attributed_venue_id`, `campaign_id`, `experiment_variant` | due utenti, campagna, struttura di presenza, prenotazione convertita | referrer ≠ invitato; un solo edge validato in ingresso per utente; validazione solo con voto/UGC/invito VIP |
| **Campaign** (5) | `id`, `code`, `name`, `kind` (5 tipologie), `referrer_user_id`, `venue_id`, `starts_at`, `ends_at`, `budget_eur`, `reward_cap`, `status`, `created_at`, `experiment` | referrer, struttura, edge e voucher che la citano | codice unico anche rispetto ai codici invito; `budget_eur > 0`; `reward_cap > 0`; inizio < fine |
| **CampaignExperiment** (1, incorporato in `FESTA1`) | `id`, `status` (`running`/`paused`/`ended`), `split_b_pct` (5-95), `primary_metric` (`conversion_rate`/`revenue`/`reward_redemption`), `sample_goal`, `variants{A,B}` (`label`, `headline`, `welcome_pct` 5-30), `started_at`, `updated_at`, `ended_at`, `winner` | campagna | un solo esperimento non concluso per campagna; concluso non si modifica; testi 8-120 caratteri; campione ≥ 10 |
| **RewardVoucher** (7) | `id`, `user_id`, `venue_id`, `reward_type` (3), `qr_token`, `status` (`issued`/`redeemed`/`expired`), `issued_at`, `expires_at`, `redeemed_at`, `used_on_booking_id`, `value_pct`, `campaign_id`, `experiment_variant` | utente, struttura, campagna, prenotazione | un solo premio di benvenuto per utente; TTL 60/90/180 giorni; consumo con `used_on_booking_id`; sconto ≤ budget residuo |
| **Badge** (8) | `id`, `user_id`, `type` (`badge`/`impact_distinction`/`verifiable_certificate`), `code`, `label`, `metadata_json`, `verification_hash`, `issued_at` | utente | un badge per codice e utente; hash firmato verificabile |

#### Esperienze, presenza e pagamenti

| Entità (seed) | Campi principali | Relazioni | Vincoli |
| --- | --- | --- | --- |
| **TourismExperience** (5) | `id`, `venue_id`, `title`, `category` (1-5), `linked_recipe_ids[]`, `price_eur`, `description`, `capacity`, `booked` | struttura, ricette | `booked ≤ capacity` |
| **ExperienceBooking** (4) | `id`, `user_id`, `experience_id`, `seats`, `status` (`booked`/`cancelled`), `created_at`, `referral_edge_id`, `attributed_referrer_id`, `amount_eur` | utente, esperienza, edge di attribuzione | posti disponibili; importo calcolato con un solo beneficio |
| **EventAccreditation** (4) | `id`, `user_id`, `experience_id`, `booking_id`, `type` (`visitor`/`showcooking`/`popular_jury`/`vip_guest`), `status` (`issued`/`confirmed`/`checked_in`), `payment_method`, `payment_status`, `price_eur`, `discount_eur`, `amount_eur`, `qr_token`, `created_at`, `confirmed_at`, `paid_at` | prenotazione (uno per booking), esperienza, utente | emesso dal flusso di prenotazione; check-in solo con presenza confermata e pagamento registrato |
| **TableQr** (0 nel seed) | `id`, `venue_id`, `recipe_id`, `label`, `token`, `created_at` | struttura, ricetta | token firmato; creato da owner/manager/staff |

#### Comunicazione, misura e configurazione

| Entità (seed) | Campi principali | Relazioni | Vincoli |
| --- | --- | --- | --- |
| **Notification** (4) | `id`, `user_id`, `kind` (8 tipi), `category` (4), `subject`, `body`, `email`, `status` (`queued`/`sent`/`suppressed`), `created_at`, `scheduled_at`, `sent_at`, `read_at`, `dedupe_key`, `meta` | utente | una sola notifica per utente e `dedupe_key` (idempotenza per evento) |
| **NotificationSettings** (45) | `user_id`, `email_enabled`, `categories{referral, rewards, bookings, campaigns}` | utente | una riga per utente |
| **MarketingEvent** (14) | `id`, `type` (21 tipi), `user_id`, `code`, `channel`, `at`, `meta` | nessuna FK: è un registro di audit | nessun dato personale nel `meta`; cap 5.000 eventi in memoria (FIFO) |
| **SurveyResponse** (0) | `id`, `user_id`, `context` (`post_vote`/`post_booking`), `question`, `answer`, `created_at` | utente | contesto a due valori; nessun limite di risposte per utente |
| **FeatureFlag** (4) | `key`, `enabled`, `variant`, `description` | — | set chiuso di quattro chiavi, aggiornate per chiave (nessuna creazione a runtime) |
| **Counters** (3) | `vote`, `voucher`, `ugc` | — | contatori di telemetria, non fonte di verità |
| **PressBooking** (0) | `id`, `user_id`, `venue_id`, `date`, `status`, `created_at` | utente, struttura | una richiesta per data e struttura |

### 14.4 Invarianti applicate dal codice

| Invariante | Dove | Test |
| --- | --- | --- |
| Email e codici invito unici; codice a 8 caratteri Crockford | `newReferralCode`, `registerWithReferral` | `referral`, `wave1` |
| Referrer ≠ invitato; al massimo un edge validato in ingresso | `canRefer`, `claimReferral`, `hasIncomingEdge` | `referral`, `marketing` |
| Validazione solo con voto/UGC (o invito VIP) e finestre 14/180 giorni | `markReferralValidated`, `claimReferral` | `referral`, `wave1` |
| Un solo premio di benvenuto per utente; un solo beneficio per prenotazione (20% prima del 10%) | `grantWelcomeReward`, `resolveBookingBenefit` | `wave1`, `marketing` |
| Premio non emesso se cap o budget della campagna sono esauriti; sconto ≤ budget residuo | `campaignRewardRoom`, `campaignBudgetUsed` | `wave2` |
| Un solo esperimento non concluso per campagna; split 5-95, campione ≥ 10, testi 8-120, premio 5-30 | `startCampaignExperiment`, `updateCampaignExperiment` | `experiment` |
| Assegnazione A/B deterministica: stessa chiave ⇒ stessa variante | `pickVariant` (`src/lib/experiment.ts`) | `experiment` |
| Una sola esposizione per visitatore, con chiave hashata | `recordCampaignExperimentExposure` | `experiment` |
| Una sola sfida aperta per ricetta; un badge per utente e codice | `createChallenge`, `issueBadge` | `challenges` |
| Una sola notifica per utente e `dedupe_key` | `queueNotification` | `wave3` |
| Permessi: owner/manager gestiscono, staff opera, admin è trasversale | `src/lib/authz.ts` | `authz` |

### 14.5 Persistenza e ciclo di vita dello stato

1. **Avvio**: `db()` carica `data/db.json`; se `schema_version` ≠ `SCHEMA_VERSION` fa un backup
   `db.json.bak-<timestamp>` (max 5) e riparte dal seed.
2. **Scrittura**: le API chiamano `persistSoon(state)` (debounce 300 ms) che serializza l'intero
   documento con `writeFileSync` — **non atomico**, senza lock (§P0-5 della revisione).
3. **Test**: `MARCHE_NO_PERSIST=1` disattiva la scrittura su file.
4. **Reset demo**: `rm -f data/db.json*` e riavvio.
5. **Limiti**: `marketingEvents` tagliato a 5.000 elementi; nessuna paginazione delle collezioni.

### 14.6 Migrazione a PostgreSQL (mappatura)

| Collezione JSON | Tabella | Chiave e vincoli | Indici consigliati |
| --- | --- | --- | --- |
| `users` | `users` | `id` PK, `email` UNIQUE (citext), `referral_code` UNIQUE char(8), `role`/`status_tier` enum | `(device_id)`, `(created_at)` |
| `venues` | `venues` | `id` PK, `owner_user_id` FK, `province` enum | `(province)`, `(owner_user_id)` |
| `venueMemberships` | `venue_memberships` | PK, UNIQUE(`user_id`,`venue_id`), `role` enum | `(venue_id)` |
| `recipes` | `recipes` | PK, `venue_id` FK, `mode` enum, `ingredients`/`techniques`/`allergens` JSONB | `(venue_id)`, GIN su `ingredients` |
| `votes` | `votes` | PK, UNIQUE(`user_id`,`recipe_id`) | `(recipe_id)` |
| `referralEdges` | `referral_edges` | PK, FK referrer/referred, CHECK referrer ≠ referred, `token` UNIQUE | `(referrer_id)`, `(referred_id)`, `(campaign_id)`, `(status)` |
| `campaigns` | `campaigns` | PK, `code` UNIQUE, CHECK `budget_eur > 0`, CHECK `starts_at < ends_at` | `(venue_id)`, `(status)` |
| `campaigns[].experiment` | `campaign_experiments` | PK, `campaign_id` FK UNIQUE, CHECK `split_b_pct BETWEEN 5 AND 95` | `(status)` |
| `vouchers` | `reward_vouchers` | PK, FK utente/struttura/campagna/prenotazione | UNIQUE parziale `(user_id) WHERE reward_type = 'welcome_10_percent'`; `(expires_at)` |
| `badges` | `badges` | PK, UNIQUE(`user_id`,`code`) | `(user_id)` |
| `experiences` / `experienceBookings` | `experiences` / `bookings` | FK struttura/ricetta; `seats > 0` | `(experience_id)`, `(referral_edge_id)` |
| `accreditations` | `accreditations` | PK, `booking_id` UNIQUE, `qr_token` UNIQUE | `(status)`, `(payment_status)` |
| `notifications` | `notifications` | PK, UNIQUE(`user_id`,`dedupe_key`), `category` enum | `(user_id, status)`, `(scheduled_at)` |
| `notificationSettings` | `notification_settings` | `user_id` PK/FK, categorie JSONB | — |
| `marketingEvents` | `marketing_events` | PK, `type` enum, `meta` JSONB | `(at)` BRIN, `(type, at)`, partizionamento mensile |
| `surveys` / `flags` / `pressBookings` | `surveys` / `feature_flags` / `press_bookings` | PK, `key` UNIQUE per i flag | — |
| `counters` | `counters` | `key` PK, `value` bigint | — |

Regole di migrazione: importi in **centesimi interi** (`numeric(10,2)` solo in lettura), timestamp
`timestamptz` in UTC, budget e cap aggiornati in transazione con `SELECT … FOR UPDATE` sulla
campagna, esperimenti conclusi immutabili per trigger, `meta` e `criteria` in JSONB con schema
validato da zod. La migrazione deve essere **versionata** (Prisma o SQL numerato) e accompagnata da
un test di andata e ritorno sui dati reali: oggi il cambio di `schema_version` ricostruisce il seed
(§P0-6).

### 14.7 Dove vive lo schema nel codice

| File | Ruolo |
| --- | --- |
| `src/lib/types.ts` | Definizione di `DbState` e di tutte le entità, enum e relazioni |
| `src/lib/seed.ts` | `SCHEMA_VERSION` e dati demo coerenti (45 utenti, 36 edge, 5 campagne, esperimento A/B) |
| `src/lib/store.ts` | Caricamento, persistenza, backup e reset su cambio schema |
| `src/lib/domain.ts` | Invarianti pure: codici, token, tier, punteggi, finestre temporali |
| `src/lib/service.ts` | Transizioni di stato: claim, validazione, premi, campagne, notifiche, esperimenti |
| `src/lib/experiment.ts` | Assegnazione A/B deterministica e statistica del verdetto |
| `src/lib/authz.ts` | Permessi per ruolo e appartenenza |
| `src/app/api/**` | Superficie di accesso: validazione dell'input, autorizzazione, risposta |

