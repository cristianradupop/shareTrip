# Raport de performanță: rularea de bază (înainte de optimizări)

Data: 2026-11-29 · Plan: [test-plan.md](test-plan.md) · Mediu: build-ul de producție local (`next start`), baza `tripshare_load` (PostgreSQL 18 local), poze în proiectul Supabase de test.

**Date:** 300 de utilizatori, 72.000 de excursii, 192.922 de membri, 93.027 de cereri, 5.641 de chaturi de grup cu 112.820 de mesaje, 600 de poze (357 MB). Baza are 134 MB.

> **Atenție la interpretare:** totul a rulat pe un singur calculator: aplicația (un singur proces server-app, cu 3 conexiuni la bază), baza de date, k6 și browserul. Pe Vercel fiecare instanță are tot 3 conexiuni, dar instanțele se înmulțesc sub încărcare. Timpii absoluți sunt deci mai slabi decât în producție. Ce contează aici: **unde** se duce timpul și **cât câștigă** fiecare optimizare, măsurat în aceleași condiții.

## 1. Pe scurt

- **Fără încărcare, aplicația e rapidă.** Toate API-urile răspund sub 300 ms, cu o excepție: `/joiner/trips` are TTFB 1,6 s.
- **Cu 300 de utilizatori, sistemul se saturează.** Throughput-ul total e doar **14,7 cereri/s**. Mediana API-urilor urcă la **6,8 s**, cea a paginilor la **27,7 s**, iar **6,35%** dintre cereri eșuează (conexiuni închise; proxy-ul server-admin → server-app taie la 30 s).
- **La vârf** (300 de utilizatori în 30 de secunde), câteva cereri rămân blocate **5–6 minute** (p99 ≈ 380 s).
- **Cauza principală e în baza de date.** O singură interogare, feed-ul de excursii, ocupă cele 3 conexiuni ale serverului: a fost prinsă rulând în **187 din 60 de eșantioane** (adică adesea de mai multe ori în același moment), cu până la 463 ms pe execuție. Tot ce vine după ea stă la coadă.

## 2. Paginile în browser (4G lent, CPU 4×, mediane)

| Pagină | Server liber: TTFB / LCP | Sub 300 de useri: TTFB / LCP | KB total / poze |
|---|---|---|---|
| `/` | 279 ms / 1,9 s (prima vizită: 6,7 s) | 7,5 s / 19,8 s | 1.146 / 728 |
| `/joiner` | 195 ms / 1,2 s | 31,3 s / 34,2 s | 526 / 137 |
| `/joiner/trips` | **1,6 s** / 2,7 s | 34,7 s / 36,3 s | 455 / 0 |
| `/organizer` | 268 ms / 2,5 s | **52,4 s** / 55,3 s | 695 / 268 |
| `/joiner/messages` | 282 ms / 1,3 s | 41,6 s / 42,8 s | 565 / 22 |

Ținta din plan, LCP p75 < 2,5 s, e atinsă fără încărcare doar pe 3 din cele 5 pagini și pe niciuna sub încărcare.

## 3. API-urile sub 300 de utilizatori (k6, profilul de bază, 21 de minute, 19.021 de cereri)

| Endpoint | p50 | p95 | Cereri |
|---|---|---|---|
| `GET /api/feed` (anonim) | 6,3 s | 8,1 s | 1.408 |
| `GET /api/feed?cursor` | 6,5 s | 8,4 s | 5.580 |
| `GET /api/feed/cities` | 6,3 s | 8,0 s | 1.408 |
| `GET /api/feed` (autentificat) | 18,4 s | 21,7 s | 517 |
| `GET /api/joiner/trips` | 17,7 s | 21,2 s | 537 |
| `GET /api/organizer/trips` | 17,5 s | 21,1 s | 613 |
| `GET /api/organizer/trips/[id]/requests` | 23,0 s | 27,4 s | 606 |
| `GET /api/conversations` | 12,2 s | 27,5 s | 73 |
| `GET /api/conversations/[id]/messages?after` | **30,0 s** (timeout) | 31,0 s | 786 |
| `POST /api/trips` (poză 0,4–1,9 MB) | 19,2 s | 22,1 s | 187 |
| pagini SSR (`/joiner`, `/organizer`, …) | 32–48 s | 38–55 s | — |

Ținte din plan: p95 < 300 ms la citiri, < 1,5 s la upload. **Nicio țintă nu e atinsă** sub încărcare.

## 4. Baza de date sub încărcare (120 s de eșantionare `pg_stat_activity`)

- **Conexiuni:** cel mult 6 active (3 ale server-app + scripturile de eșantionare), niciuna inactivă. Pool-ul e mereu plin, deci cererile așteaptă o conexiune liberă.
- **Ce rula cel mai des:**

| Interogare | Prinsă rulând | Maxim | Sursă |
|---|---|---|---|
| Feed (excursii + `joined_counts`) | 187× | 463 ms | `server-app/src/data/trips.ts` `getFeed`, `joinedCounts` (linia 14) |
| Număr de mesaje necitite | 25× | 151 ms | `server-app/src/data/chat.ts` `countUnread` (la fiecare layout de pagină) |
| Excursiile organizatorului | 11× | 108 ms | `trips.ts` `getOrganizerTrips` + `pendingCounts` |
| Lista de orașe | 8× | 54 ms | `trips.ts` `getActiveCities` |
| Statistici organizator | 6× | 111 ms | `/api/organizer/stats` |

## 5. Ipotezele din plan: ce s-a confirmat

| # | Ipoteză (test-plan §6) | Verdict | Dovada |
|---|---|---|---|
| 1 | `joinedCounts` numără membrii pe tot tabelul la fiecare feed | **Confirmată, cauza nr. 1** | interogarea dominantă în §4; toate endpoint-urile de feed au p50 ~6,3 s |
| 2 | Indexul nu se potrivește cu sortarea feed-ului | De verificat cu `EXPLAIN` (pasul 5) | — |
| 3 | Lista de orașe scanează tot, fără cache | Confirmată, impact mediu | 8× în §4, aceeași latență ca feed-ul (stă la aceeași coadă) |
| 4 | Pozele nu sunt redimensionate | **Confirmată** | `/` aduce 728 KB de poze; prima vizită LCP 6,7 s din cauza optimizării la cerere |
| 5 | Dashboard-ul organizatorului încarcă tot | **Confirmată** | `/organizer` e cea mai lentă pagină (52 s TTFB sub încărcare) |
| 6 | Inbox-ul are multe conversații | Parțial | `countUnread` rulează la **fiecare** pagină (layout), 25× în §4 |
| 7 | Verificările periodice ale chat-ului | Confirmată | `messages?after` ajunge la timeout de 30 s; 786 de cereri doar de la 30 de useri |
| 8 | Pagina principală se generează la fiecare cerere | De măsurat după optimizarea 1 | — |
| 9 | Conexiunile la bază | **Confirmată** | pool de 3 mereu plin; throughput total 14,7 cereri/s |
| — | **Nou:** `/joiner/trips` fără paginare | Confirmată | fiecare user e membru în ~640 de excursii; TTFB 1,6 s chiar fără încărcare |

## 6. Pasul 5: `EXPLAIN (ANALYZE, BUFFERS)` pe interogările reale

Am rulat funcțiile din `server-app/src/data/` pe `tripshare_load`, cu baza liberă, și am capturat SQL-ul exact trimis de aplicație. Scriptul e `server-app/scripts/load-explain.ts`, iar ieșirea completă e în `load/results/explain.txt`.

| Funcție (unde se folosește) | Timp SQL, un apel | Ce citește inutil |
|---|---|---|
| `getFeed`, pagina 1 (`/`, `/api/feed`) | **126 ms** | **tot** `trips` (72.000 de rânduri, ~53.000 sortate ca să rămână 21) + **tot** `trip_members` (193.000 de rânduri, grupate în 62.000 de numărători, de 2 ori în paralel) |
| `getFeed`, pagina 2 (cursor) | 117 ms | la fel |
| `getFeed`, autentificat | 110 ms | la fel |
| `countUnread` (**layout-ul fiecărei pagini** autentificate) | **64 ms** | tot `messages` (113.000), `conversations`, `trips` |
| `getSuggestedTrips` (`/joiner`) | 46 ms | tot `trip_members` (același `joinedCounts`) |
| `getOrganizerTrips` (`/organizer`) | 45 ms | tot `trip_members` + tot `trip_requests`, pentru 240 de excursii |
| `getOrganizerStats` (layout `/organizer`) | 44 ms | la fel |
| `getActiveCities` (`/`) | 21 ms | tot `trips` |
| `listInbox` (`/joiner/messages`) | 21 ms (5 interogări) | — |
| `getJoinerTrips` (`/joiner/trips`) | **8 ms** | — |
| `getJoinerRequests`, `getJoinerOverview`, `listTripPeople`, `listMessages` | < 3 ms | — |

**Concluzii:**
1. **Aceeași greșeală apare în 5 funcții:** subinterogările `joinedCounts` și `pendingCounts` (`trips.ts:14` și `:22`) numără pe tot tabelul, iar abia apoi se face join-ul cu cele câteva rânduri afișate. Postgres nu poate „împinge” filtrul în interiorul `GROUP BY`.
2. **Indexul `trips_created_at_idx` nu e folosit deloc la feed.** Filtrul pe `status` și `departure_date` plus join-ul îl fac inutil, așa că se citește tot tabelul și se sortează.
3. **`countUnread` rulează la fiecare pagină autentificată** și citește toate mesajele. E al doilea cel mai mare cost, pentru că se înmulțește cu numărul de vizualizări.
4. **`/joiner/trips` e lentă din alt motiv.** SQL-ul durează doar 8 ms, deci timpul (TTFB 1,6 s) se duce la randarea a ~640 de carduri, cu un HTML de 455 KB. Soluția e paginarea în pagină, nu o schimbare în baza de date.
5. **Calcul de capacitate.** O vizualizare de pagină costă ~85–190 ms de SQL: `/` ≈ 147 ms, `/joiner` ≈ 186 ms, `/organizer` ≈ 153 ms. Cu 3 conexiuni, procesul poate servi cel mult ~15–20 de pagini pe secundă, iar k6 a măsurat 14,7 cereri/s. Plafonul vine din SQL, nu din Node.

**Ce așteptăm după corecturi:** numărătorile făcute doar pentru rândurile afișate (subinterogare corelată sau `LATERAL`, cu indexurile existente `trip_members_pkey` și `trip_requests_trip_status_idx`), plus un index parțial `trips (created_at desc, id desc) where status in ('active','full')`, ar trebui să aducă feed-ul de la ~120 ms la câteva milisecunde. `countUnread` are nevoie de un index pe `messages (conversation_id, created_at)` folosit corect, sau de o formulare care pornește de la conversațiile userului. Estimarea e de 10–20 de ori mai multă capacitate pe aceleași 3 conexiuni. Fiecare estimare se verifică la pasul 7.

## 7. Ordinea propusă pentru optimizări (pasul 6)

1. **Feed fără `GROUP BY` pe tot tabelul**: numărarea membrilor doar pentru cele 20 de rânduri afișate, plus indexul potrivit sortării. Cel mai mare câștig așteptat, pentru că eliberează coada de conexiuni pentru toate celelalte cereri.
2. **Paginare pe `/joiner/trips` și `/organizer`**, cu numărarea cererilor doar pentru rândurile afișate.
3. **`countUnread` mai ieftin**: rulează la fiecare pagină, deci merită un index dedicat sau o variantă care se oprește la primul mesaj necitit.
4. **Poze redimensionate la upload** (copertă + thumbnail WebP), ca să scadă LCP-ul și să nu mai depindem de optimizarea la cerere.
5. **Cache de 60 s pentru lista de orașe** și, după măsurare, pentru prima pagină de feed a vizitatorilor anonimi.
6. **Verificări de chat cu interval care crește** când nu apar mesaje noi.

După fiecare optimizare: aceeași rulare (`PROFILE=base`, aceleași date), iar rezultatul se adaugă aici ca rând „după”.

## Fișiere brute

`load/results/` (ignorat de git, pe mașina care a rulat testul): `pages-idle-*.json`, `pages-during-base-*.json`, `base-*.json`, `spike-*.json`, `db-sample-base.txt`, `base-console.txt`, `spike-console.txt`.

## 8. După optimizarea 1: numărători limitate la rândurile afișate (2026-11-29)

Schimbarea: `specs/feed-scoped-counts/`. Numărătorile de membri și de cereri se fac doar pentru excursiile returnate, prin subinterogări corelate, în cele 6 funcții din `server-app/src/data/trips.ts`. S-a adăugat indexul parțial `trips_feed_idx` (migrația 0006). Răspunsurile API sunt identice: 74 + 12 comparații vechi/nou pe datele reale, iar singura diferență vine dintr-o egalitate de `created_at` care exista deja (vezi mai jos). Baza `tripshare_load` a fost regenerată identic înainte de rulare.

### SQL (un apel, baza liberă, `load-explain.ts`)

| Funcție | Înainte | După | Plan după |
|---|---|---|---|
| `getFeed`, pagina 1 | 166,7 ms | **1,3 ms** | `trips_feed_idx`, se oprește după 21 de rânduri |
| `getFeed`, pagina 2 (cursor) | 186,1 ms | **0,7 ms** | `trips_feed_idx` |
| `getFeed`, oraș | 39,8 ms | **1,2 ms** | `trips_feed_idx` (indexul separat pentru orașe nu mai e necesar) |
| `getFeed`, autentificat | 173,7 ms | **2,0 ms** | `trips_feed_idx` |
| `getTripsSince` | 40,8 ms | **0,6 ms** | — |
| `getSuggestedTrips` | 47,0 ms | **0,8 ms** | fără scan complet pe `trip_members` |
| `getOrganizerTrips` | 46,6 ms | **2,2 ms** | fără scan complet |
| `getOrganizerStats` | 46,8 ms | **1,1 ms** | fără scan complet |
| `getOrganizerTripForEdit` | 0,2 ms | 0,1 ms | `trips_pkey` |

În niciuna dintre aceste interogări nu mai apare un Seq Scan pe `trip_members` sau pe `trip_requests`.

### Sub 300 de utilizatori (k6, profilul de bază, 21 de minute, aceleași date)

| | Înainte | După |
|---|---|---|
| Cereri totale | 19.021 | **26.259 (+38%)** |
| Cereri eșuate | 6,35% | **3,10%** |
| Conexiuni DB active (medie / maxim, din 3) | 3 / 3 (pool mereu plin) | **1,0 / 3** |
| `GET /api/feed` p50 / p95 | 6,3 s / 8,1 s | **2,1 s / 8,8 s** |
| `GET /api/feed?cursor` p50 | 6,5 s | **2,5 s** |
| `GET /api/organizer/trips` p50 | 17,5 s | **2,5 s** |
| `GET /api/organizer/trips/[id]/requests` p50 | 23,0 s | **3,0 s** |
| `GET /api/joiner/trips` p50 | 17,7 s | **2,0 s** |
| Polling chat `messages?after` p50 | 30,0 s (timeout) | **3,5 s** |
| `POST /api/trips` (poză) p50 | 19,2 s | **7,7 s** |
| Pagini SSR p50 (`/`, `/joiner`, `/organizer`) | 6,9 / 32,0 / 48,2 s | 15,1 / 19,5 / 24,9 s |
| Pagini SSR p95 | 15–55 s | 27–60 s (multe ating limita de 60 s) |

**Interpretare:**
- **Baza de date nu mai e gâtul de sticlă.** Interogarea care ocupa pool-ul a dispărut din eșantioane, iar cel mai des văzute acum sunt `countUnread` (21×, maxim 129 ms) și lista de orașe (15×, maxim 62 ms), adică optimizările 3 și 5.
- **API-urile răspund de 3–9 ori mai repede la mediană,** iar throughput-ul crește cu 38%.
- **Paginile randate pe server nu s-au îmbunătățit.** La p95 unele au crescut, pentru că acum aceleași procese Node servesc cu 38% mai multe cereri API, iar k6, browserul, Postgres și cele două servere împart același procesor. Coada s-a mutat din baza de date în CPU-ul proceselor Node (randarea React a paginilor mari, de exemplu `/joiner/trips` cu ~640 de carduri). Pe Vercel, procesele se înmulțesc pe instanțe separate, deci efectul local e exagerat. Pasul următor util e paginarea (optimizarea 2), care reduce direct munca de randare.
- **Determinism:** `getOrganizerTrips` sortează doar după `created_at`. Excursiile create în aceeași tranzacție ies în ordine arbitrară, la fel înainte și după. Propunere separată: a doua cheie de sortare, `id`.

Fișiere brute (ne-commitate): `load/results/explain-before.txt`, `explain-after.txt`, `base-after-console.txt`, `db-sample-after.txt`, `pages-idle-after-*.json`, `pages-during-base-after-console.txt` (măsurarea în browser sub încărcare a trecut de limita de 120 s la `/organizer`).

## 9. După issue #44: fără apelul nepaginat al Joiner-ului (2026-11-29)

Schimbarea: `specs/joiner-paged-calls/`, construită peste paginarea din PR #45 (ADR 0007). Dashboard-ul `/joiner` citește numărătorile din `/api/joiner/overview` (plus numărul exact `upcoming`) și previzualizări limitate: `?list=trips&when=upcoming&limit=2`, `?list=requests&limit=3`, `?list=suggested&limit=3`. `/joiner/trips/[id]` citește o singură excursie prin `GET /api/joiner/trips/[id]`. Apelul vechi `GET /api/joiner/trips` fără `list` răspunde acum 400; înainte întorcea toate cele ~640 de excursii și ~330 de cereri ale userului.

**Echivalență pe date reale:** 674 de comparații vechi/nou (`tripshare_load` + `tripshare`), 0 diferențe: previzualizări = primele N din lista veche filtrată, `overview.upcoming` = numărătoarea veche din JS, detaliile identice cu `findJoinerTrip`. Singura diferență, intenționată: excursiile la care userul e doar membru (13 pe baza demo) au acum coperta și avatarul reale.

### SQL (`load-explain.ts`, un apel)

| Interogare nouă | Timp |
|---|---|
| `getUpcomingJoinerTrips` (preview 2) | 1,6 ms |
| `getRecentJoinerRequests` (preview 3) | 2,1 ms |
| `getJoinerTripDetail` (cerere / doar membru) | 0,3 / 0,2 ms |
| `getJoinerOverview` (2 interogări, cu `upcoming`) | 8,9 ms |

Niciun Seq Scan pe `trip_members` / `trip_requests`.

### Paginile, server liber (4G lent, CPU 4×, mediane din 5 rulări)

| Pagină | TTFB | LCP | Total |
|---|---|---|---|
| `/joiner` | 184 ms | 1,3 s | 391 KB |
| `/joiner/trips/[id]` | 152 ms | 2,5 s | 535 KB |

### k6, doar scenariul Joiner (`SCENARIOS=joiner`, 90 de useri, 21 de minute, aceleași date)

| | Rezultat |
|---|---|
| Cereri totale / eșuate | 24.611 / **0,00%** |
| Răspunsuri Joiner cu mai mult de 50 de rânduri | **0** (toate verificările „≤ 50 rows” trec) |
| `page /joiner` p50 / p95 | 1,43 s / **2,18 s** |
| `page /joiner/trips/[id]` p50 / p95 | 1,44 s / **2,19 s** |
| `GET /api/joiner/trips?list=requests&limit` p50 / p95 | 0,73 / 1,32 s |
| `GET /api/joiner/trips?list=trips` (paginat, size 50) p50 / p95 | 0,87 / 1,46 s |
| Apelul vechi nepaginat (§3: p50 17,7 s) | eliminat (400) |

**Ținta din spec, p95 < 1 s pentru `/joiner` și pentru detalii, NU e atinsă** (2,2 s). Un eșantion `pg_stat_activity` de 90 s, cu aceeași încărcare, arată cauza: pool-ul de 3 conexiuni e plin (în medie 3,0 active), iar interogarea dominantă e **`countUnread`**, prinsă de 92 de ori, cu maxim 209 ms. Ea rulează în layout-ul fiecărei pagini autentificate, iar dashboard-ul o mai cheamă o dată. Pe locul doi e lista paginată `getJoinerTripsPage` (24×, maxim 149 ms; Seq Scan pe `trips`, vezi §5). Interogările acestei schimbări apar doar marginal, la 1–15 ms. Următorul pas e deci **optimizarea 3 (mesaje necitite)**, nu altceva în această schimbare.

Fișiere brute (ne-commitate): `load/results/explain-44.txt`, `pages-idle-44-*.json`, `base-joiner-44-console.txt`, `spike-joiner-44-console.txt`.

## 10. După optimizarea 3: mesaje necitite (2026-11-29)

Schimbarea: `specs/unread-count/`. `countUnread` (`server-app/src/data/chat.ts`), apelat de `GET /api/conversations/unread` și de fiecare mark-read, pornește acum de la conversațiile vizibile ale userului: un CTE cu `UNION` din trei ramuri (organizator, DM ca joiner, membru), apoi câte o numărătoare `LATERAL` pe conversație prin `messages_conversation_created_idx`. Partea `hasSent` folosește noul index `messages_sender_idx` (migrația 0007, doar `CREATE INDEX`). În server-admin, `getUnread` (`src/lib/unread.ts`, React `cache()`) e folosit de layout-ul Joiner, de layout-ul Organizer și de dashboard-ul `/joiner`, deci endpoint-ul se cheamă o singură dată pe pagină. Contractul API e neschimbat.

**Echivalență pe date reale:** 164 de comparații vechi/nou (`tripshare_load`: cei mai „grei” useri, doar organizatori, doar membri, DM-uri, fără marcaje de citire, fără mesaje trimise, 50 aleatori; `tripshare`: toți userii), **0 diferențe**. În plus, `unreadTotal` nou = totalul de necitite din `listInbox` pentru fiecare user.

### SQL (`load-explain.ts`, un apel, baza liberă)

| Interogare | Înainte | După | Plan după |
|---|---|---|---|
| `countUnread`, user oarecare | 69,0 ms | **3,6 ms** | `messages_conversation_created_idx` per conversație |
| `countUnread`, userul cu cei mai mulți membri | 66,1 ms | **4,0 ms** | idem |
| `hasSent` | Seq Scan pe `messages` (oprit la primul rând) | **Index Scan** `messages_sender_idx` | — |

Nu mai apare niciun Seq Scan pe `messages` (~113.000 de rânduri). Rămâne un Seq Scan pe `conversations` (5.641 de rânduri, sub 0,3 ms), în ramura de organizator; spec-ul cere doar eliminarea celui pe `messages`, deci îl lăsăm.

### Paginile, server liber (4G lent, CPU 4×, mediane din 5 rulări)

| Pagină | TTFB | LCP | Total |
|---|---|---|---|
| `/joiner` (§9) | 184 ms | 1,3 s | 391 KB |
| `/joiner` (acum) | **154 ms** | **1,2 s** | 526 KB |

Diferența de KB (391 → 526) nu a fost analizată. Schimbarea nu atinge ce trimite pagina (doar câte apeluri face serverul), dar datele userului s-au schimbat între rulări.

### k6, doar scenariul Joiner (`PROFILE=base SCENARIOS=joiner`, 90 de useri, 21 de minute)

| | §9 | Acum |
|---|---|---|
| Cereri totale / eșuate | 24.611 / 0,00% | **31.122 (+26%) / 0,00%** |
| `page /joiner` p50 / p95 | 1,43 s / 2,18 s | **0,15 s / 0,46 s** |
| `page /joiner/trips/[id]` p50 / p95 | 1,44 s / 2,19 s | **0,11 s / 0,40 s** |
| `page /joiner/trips` p50 / p95 | — | 0,13 s / 0,42 s |
| `page /joiner/requests` p50 / p95 | — | 0,15 s / 0,44 s |
| `GET /api/joiner/trips?list=requests&limit` p50 / p95 | 0,73 / 1,32 s | **0,03 / 0,16 s** |
| `GET /api/joiner/trips?list=trips` p50 / p95 | 0,87 / 1,46 s | **0,19 / 0,33 s** |

**Ținta p95 < 1 s pentru `/joiner` și pentru detalii e atinsă** (0,46 s și 0,40 s; în §9 era 2,2 s).

Două observații despre rulare:
- Rularea din 2026-11-29 (`base-joiner-unread-console.txt`) a durat 70 de minute în loc de 21, la doar 4,3 cereri/s (calculatorul a fost probabil suspendat), deci nu e folosită aici. Rularea de mai sus e din 2026-12-01.
- Baza `tripshare_load` nu a fost regenerată între cele două rulări, așa că în rularea de mai sus userii nu mai aveau excursii noi la care să ceară alăturarea: `POST /api/trips/[id]/request` are n = 0. Restul fluxului Joiner (doar citiri) e complet.

### Baza de date sub încărcare (eșantion `pg_stat_activity`, 90 s, după urcarea la 90 de useri)

Conexiuni active: medie **1,6**, maxim 5 (în §9 pool-ul era mereu plin, 3,0 / 3).

| Interogare | Apariții | Maxim |
|---|---|---|
| `getJoinerTripsPage` (`?list=trips`, paginat) | 51 | 191 ms |
| sesiunea Better Auth (`session.token`) | 6 | 7 ms |
| **`countUnread`** (CTE `visible`) | **4** | **6 ms** |
| user Better Auth | 2 | 7 ms |
| `hasSent` (`messages.sender_id`) | 2 | 3 ms |

În §9, `countUnread` era prima, cu 92 de apariții și maxim 209 ms; acum e pe locul 3, cu maxim 6 ms. Interogarea dominantă e lista paginată de excursii a joiner-ului (Seq Scan pe `trips`, vezi §5 și §9), care e candidatul pentru o optimizare următoare.

Fișiere brute (ne-commitate): `load/results/explain-unread-before.txt`, `explain-unread-after.txt`, `pages-idle-unread-2026-12-01T16-26-29.json`, `base-joiner-unread2-console.txt`, `db-sample-unread-base.txt` (plus rularea anulată `base-joiner-unread-console.txt` și eșantionul anterior `db-sample-unread.txt`).
