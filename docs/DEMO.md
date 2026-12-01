# ChessMind AI — 8-minute demo

## What this profile shows

This runbook matches the current `.env.real` frontend settings:

- **REAL BACKEND:** sign-in/authentication and game upload, listing, and replay.
- **MOCK DATA:** analysis, explanations, coach, puzzles, learning, and historical search.
- The amber banner reads: **MOCK DATA: analysis, explanations, coach, puzzles, learning, historical**.
- Integrations are not shown in the current navigation.

The labels below refer to the data source for the interaction being shown. Historical search results are mock data, while importing a selected result uploads a generated PGN to the real games backend.

## Prepare before the demo

Use a disposable database whose name ends in `_scratch`. Never use the real `chessmind` database for this demo. The seed script refuses any database name that does not end in `_scratch` or `_test`.

> Always open `http://127.0.0.1:3000`, not `localhost`. The page and the API must use the same host name, or the browser does not send the session cookie.

### One-command database reset (recommended)

```powershell
.\scripts\reset-demo.ps1
```

This script:
1. Refuses to run unless the target database is exactly `chessmind_demo_scratch`.
2. Ensures the `chessmind-postgres` container is running and healthy.
3. **Backs up the database first** to `F:\Utsav\backups\chessmind_demo_scratch_<timestamp>.dump` (use `-SkipBackup` to skip).
4. Stops `chessmind-api` and `chessmind-worker`.
5. Prompts for `RESET` confirmation (safety guard).
6. Terminates connections, drops and recreates `chessmind_demo_scratch` WITH (FORCE) via **three separate** `docker exec ... psql` calls.
7. Runs `alembic upgrade head` from the host (`backend/`) with `DATABASE_URL` pointing to the demo database.
8. Runs `scripts/seed.py` to create `demo@example.com` / `ChessDemo2026!` with the two demo games (Scholar's mate and Fool's mate).
9. Starts `chessmind-api` and waits for `/docs` endpoint.
10. Starts `chessmind-worker`, waits for `/docs` again, then verifies with retries (login up to 5×, 3 s apart).
11. Verifies via API: logs in with session cookie, GET `/api/v1/games` (no trailing slash), confirms ≥2 games.
12. Prints the demo URL (`http://127.0.0.1:3000`) and a reminder that the frontend needs its own window.

**On failure before seed completes:** the script restarts API and worker, prints the backup file path, and shows restore commands.  
**On failure after seed completes:** prints "Reset completed, but verification failed: <error>. Check the API manually" and leaves containers running.

**Options:**
- `-DemoPassword "YourPassword"` — set a custom demo password (default: `ChessDemo2026!`)
- `-SkipSeed` — skip the seeding step
- `-SkipBackup` — skip the automatic backup step
- `-SkipConfirm` — **automation only** — skip the RESET confirmation prompt
- `-WhatIf` — print every command without executing

### Manual steps (if not using the reset script)

Create the environment variables in PowerShell:

```powershell
$env:DB_NAME = "chessmind_demo_scratch"
$env:DATABASE_URL = "postgresql+asyncpg://chessmind:chessmind@127.0.0.1:5432/$env:DB_NAME"
$env:DEMO_EMAIL = "demo@example.com"
$env:DEMO_PASSWORD = "ChessDemo2026!"
```

Start Postgres and wait for health:

```powershell
docker compose -f infra/docker-compose.yml up -d postgres
# wait until `docker inspect --format='{{.State.Health.Status}}' chessmind-postgres` returns "healthy"
```

Apply migrations and seed:

```powershell
docker compose -f infra/docker-compose.yml up -d postgres
Push-Location backend
$env:DATABASE_URL = "postgresql+asyncpg://chessmind:chessmind@127.0.0.1:5432/chessmind_demo_scratch"
python -m alembic upgrade head
Pop-Location
python scripts/seed.py
```

Start API and worker:

```powershell
docker compose -f infra/docker-compose.yml up -d api worker
```

## Frontend

Copy the non-secret frontend values from `.env.real` into `frontend/.env.local`; do not source backend database settings into Docker Compose. Confirm these frontend values:

```dotenv
NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
NEXT_PUBLIC_MOCK_DOMAINS=analysis,explanations,coach,puzzles,learning,historical
```

Start the frontend from `frontend/` with `npm run dev` **in its own window**. Do **not** run `npm run build` while the dev server is running. Open `http://127.0.0.1:3000` and sign in using `demo@example.com` and the password `ChessDemo2026!`. For the puzzle sequence below, use a fresh frontend process so the mock puzzle sequence starts with the back-rank fixture.

## Timed demo script

### 0:00–0:40 — Sign in (**REAL BACKEND**)

1. Open `http://127.0.0.1:3000`.
2. On **Sign in**, enter the demo email (`demo@example.com`) and password (`ChessDemo2026!`).
3. Click **Continue**.
4. Point out the amber banner and read its listed mock domains aloud. Explain that the banner identifies where the rest of the demo uses fixtures.

### 0:40–1:35 — Open the seeded Fool's mate (**REAL BACKEND**)

1. In the top navigation, click **Games**.
2. Find the row whose subtitle is **Test Fool's Mate · 0-1**.
3. Click **Player1 vs Player2** on that row.
4. Show the replay and the final move **Qh4#**.

### 1:35–2:15 — Open the seeded Scholar's mate (**REAL BACKEND**)

1. Click **Games** in the top navigation.
2. Find **Test Mate · 1-0**.
3. Click **Player1 vs Player2**.
4. Show the final move **Qxf7#**. Both game records are seeded through the game service and read from the real backend.

### 2:15–3:25 — Open an analysis report (**MOCK DATA**)

1. Click **Games**, then open **Test Fool's Mate · 0-1**.
2. Click **Start analysis**.
3. Wait for the report to appear.
4. Click the graph point at ply 3 and point out the selected position and blunder evidence.
5. Clarify that this report comes from the analysis mock in this profile. Although the seed script queues backend analysis jobs, this screen does not display their results while `analysis` remains in the mock-domain banner.

### 3:25–4:25 — Explanations and coach (**MOCK DATA**)

1. In the report, scroll to **Explanations**.
2. Click the failed explanation item, then click **Retry** and show its regenerated status.
3. In **Coach question**, enter: `Why was g4 a mistake in this game?`
4. Click **Ask**, then click the reference for ply 3 to jump the replay.
5. If time allows, ask `What is my FIDE rating?` and show the insufficient-evidence response.

### 4:25–5:40 — Solve the puzzle sequence (**MOCK DATA**)

1. Click **Puzzles** in the top navigation.
2. On a fresh frontend process, confirm the theme is **Back rank mate**.
3. Enter `a1a8` in the move field and click **Play move**. Show the solved feedback.
4. Click **Next puzzle** and confirm the theme reads **Mate in n**.
5. Enter `Nf6+` and click **Play move**. Show the engine-reply feedback.
6. Enter `Qxh7#` and press **Enter**. Show the solved feedback.

These puzzle fixtures are served by the puzzle mock catalog; `scripts/seed.py` does not seed them.

### 5:40–6:25 — Learning profile (**MOCK DATA**)

1. Click **Learning** in the top navigation.
2. Point out the profile theme cards, recommended practice, accuracy, and trend information.
3. State that these values come from the learning mock in this profile, not from the two seeded games.

### 6:25–7:35 — Search and import a historical result (**MOCK DATA**, then **REAL BACKEND**)

1. Click the **ChessMind AI** brand at the top to return to the Dashboard.
2. In **Historical search**, fill **White player** with `Kenji Tanaka`.
3. Fill **Black player** with `Sofia Andersson`.
3. Click **Search**.
4. Show the unique candidate **Kenji Tanaka vs Sofia Andersson · Riverside Rapid · 2026-02-14 · 1-0**. The search result is mock data.
4. Click **Import game**, then click **Open replay**.
5. Explain that the candidate is synthetic mock data; importing it sends a generated, short PGN to the real games backend. It is not an import of an original historical archive PGN.

### 7:35–8:00 — Close

1. Return to the Dashboard using the **ChessMind AI** brand.
2. Re-state the real/mock boundary from the amber banner.
3. Use the following **Known limitations** slide as the closing slide.

## One-slide: Known limitations

- Only sign-in/authentication and games are real in this `.env.real` profile; analysis, explanations, coach, puzzles, learning, and historical search use mock data.
- The seeded analysis jobs are queued for the worker, but the UI report in this profile is an analysis mock.
- Puzzle fixtures and learning statistics are not created by `scripts/seed.py`.
- Historical candidates are synthetic; importing one creates a simplified PGN, not the source archive game.
- Integrations have no page in the current navigation.
- This demo does not verify real Stockfish analysis in the UI, real historical-source retrieval, or learning recommendations derived from the seeded games.

## Attribution

Puzzle positions sourced from the **Lichess puzzle database** (CC0 / public domain).  
Database file: `lichess_db_puzzle.csv.zst` from https://database.lichess.org/  
Used under CC0 license: https://creativecommons.org/publicdomain/zero/1.0/