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
