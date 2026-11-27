# ChessMind AI — Current status report

Date: 2026-11-27 (Asia/Kolkata)

## Headline

- Checklist: **17 DONE, 15 PARTIAL, 11 MISSING, 82 UNVERIFIED** out of 125.
- Strict completion: **13.6%**; lenient completion: **19.6%**.
- Must requirements at level 4 (real engine through the end-to-end product flow): **0/11 verified**. MVP gate: **NO**.
- `chessmind` was not accessed. The `chessmind_test` connection attempt stalled before returning `current_database()`; no DB-backed tests, migrations, or seed were run.
- Docker daemon access was denied. Current mock-mode Playwright could not reach readiness; backend engine integration pytest stalled before the test body. The CI file contains `pip-audit`, `npm audit`, and Gitleaks steps; none of those scanners ran locally.

Statuses follow the acceptance definitions in `docs/PROJECT_STATUS.md`. `UNVERIFIED` means the acceptance check did not complete in this audit. Historical logs are cited as historical evidence and do not upgrade an unrun current check to DONE.

## Current domain modes

| Domain | Mode in `.env.real` | Evidence |
|---|---|---|
| auth | real | Not in `.env.real` mock list; backend route exists |
| games | real | Not in `.env.real` mock list; backend route exists |
| analysis | mocked | Listed in `.env.real` |
| explanations | mocked | Listed in `.env.real` |
| coach | mocked | Listed in `.env.real` |
| puzzles | mocked | Listed in `.env.real` |
| learning | mocked | Listed in `.env.real`; backend learning route/service absent |
| historical | mocked | Listed in `.env.real`; backend historical route/service absent |

## Commands run and decisive results

| Evidence | Command | Result |
|---|---|---|
| A01 | `npm run lint` (from `frontend/`) | Exit 0; OpenAPI valid, ESLint 0 errors and 1 warning (`PuzzlePlay.tsx:242`, missing `tryMove` dependency). |
| A02 | `npm run typecheck` (from `frontend/`) | Exit 0; `tsc --noEmit` completed. |
| A03 | PowerShell: `$env:STOCKFISH_PATH=(Resolve-Path ..\tools\windows\stockfish.exe).Path; npm test` (from `frontend/`) | Exit 0; 6 files, 46 tests passed. Initial run without the variable failed as designed; rerun with it passed. |
| A04 | `npm run build` (from `frontend/`) | Exit 0; compiled and generated 9/9 static pages; same lint warning. |
| A05 | `python -m pytest tests/engine/test_math.py tests/engine/test_puzzle_rules.py tests/engine/test_uci_parser.py -q` (from `backend/`; DB env explicitly `chessmind_test`) | Exit 0; 54 passed, 2 warnings. |
| A06 | `python -m pytest tests/contract/test_contract_coverage.py tests/contract/test_route_parity.py -q` (from `backend/`; DB env explicitly `chessmind_test`) | Exit 0; 3 passed, 2 warnings. |
| A07 | `python -m ruff check app tests` (from `backend/`) | Exit 0; `All checks passed!` |
| A08 | `python -m mypy app` (from `backend/`) | Exit 1; 27 errors in 7 files. See details below. |
| A09 | DB vars set to `postgresql+asyncpg://…@127.0.0.1:5432/chessmind_test`; inline Python called `asyncpg.connect(..., timeout=5)` and `select current_database()` | First inline attempt had a syntax error; corrected connection call produced no output for >10 s and was interrupted. DB identity not confirmed; full DB suite not run. Never targeted `chessmind`. |
| A10 | `python -m pytest tests/engine/test_integration.py -vv -x --tb=short -o faulthandler_timeout=30` with absolute `STOCKFISH_PATH` and test DB env | Stalled on `test_startup_and_version`. Faulthandler: `asyncio\windows_events.py` → `proactor_events.py:_make_self_pipe` → `socket.py:socketpair/accept`; interrupted. Not skipped, no test result. |
| A11 | PowerShell: `$env:FRONTEND_PORT=3006; npm run e2e -- --workers=2` (from `frontend/`) | Current attempt emitted only Node color warnings, no Ready/test start; interrupted without a test result. Saved `frontend/e2e-mock-run.txt` is historical: 31 passed, 1 failed (multi-move puzzle). |
| A12 | Inline Python assertions and searches against PROJECT_STATUS, AGENTS, DECISIONS, CI, mocks, backend files, TRACEABILITY and RELEASE_CHECKLIST | 125 IDs match source; P0.1/.2/.7/.11, P5.6, P6.8, P10.1, P15.5/.10/.11 static checks passed; five named synthetic historical fixtures share the same pair twice (one additional non-catalog historical fixture is also in the list); TRACEABILITY spot-check 5/5 passed; learning/historical backend files absent. CI scan steps are present but were not executed locally. Grep found 2 fetch calls in `frontend/src/mocks/handlers.ts` (lines 83, 282). |
| A13 | `docker compose -f infra/docker-compose.yml config --quiet`; `docker info --format ...`; `make --version` | Compose config exit 0. Docker daemon: permission denied on Docker Desktop pipe. Make failed to start due MSYS `NtCreateDirectoryObject ... 0xC0000022`. |
| A14 | `$env:STOCKFISH_PATH=(Resolve-Path tools/windows/stockfish.exe).Path; @('uci','isready','quit') \| & $env:STOCKFISH_PATH` (PowerShell) | Exit 0; printed `uciok`, `readyok`, `id name Stockfish 16.1`. Separate `stockfish.exe --version` attempt returned `Unknown command: --version`; use the UCI handshake for version. Raw engine startup is not product E2E. |
| A15 | Python source scan for `NotImplementedError\|TODO\|FIXME\|pass # ` and test skip markers under `backend/app`, `backend/tests`, `frontend/src` | 3 hits: two TODO comments in `backend/app/services/explanation.py:408,492`, and a `NotImplementedError` handler in `backend/app/workers/main.py:215`. No skip/xfail markers found. |
| A16 | Historical test artifact `frontend/e2e-mock-run.txt` | 32 tests: 31 passed, 1 failed; failing test expects the rejected pin puzzle to be served. Not a run performed by this audit. |
| A17 | First `python -m pytest tests/engine -q` had `STOCKFISH_PATH` set but no `TEST_DATABASE_URL`; rerun set both DB vars to `chessmind_test` and Stockfish to the absolute binary | First command failed at conftest: `TEST_DATABASE_URL must be set explicitly`; rerun stalled at engine test setup; verbose follow-up produced A10 stack. No skip outcome observed. |
| A18 | `python -m pytest tests/test_database_guards.py -q` with `DATABASE_URL` and `TEST_DATABASE_URL` both set to `chessmind_test` | Exit 0; 3 passed, 2 warnings. These tests verify rejection of `/chessmind` and test URL override without connecting. |
| A19 | Historical benchmark attempt documented in `docs/PERF.md`: `STOCKFISH_PATH=<absolute tools/windows/stockfish.exe> python -u scripts/bench_analysis.py` | No console output; stopped after about 40 seconds. Wall time, positions/sec and peak memory remain unmeasured. This is historical, not a completed current run. |
| A21 | PowerShell inline Python: remove `STOCKFISH_PATH`, call `EngineConfig.from_env().validate()` | Exit 0; `path` became the repository root and `validate()` returned without error. Missing path is not caught early; no pytest skip marker exists. The actual subprocess failure was not run. |
| A20 | Acceptance checks not completed during this audit; command in the matrix is the source-defined command | UNVERIFIED by rule. Do not infer a pass from code presence or prior progress notes; use A09/A10/A11/A13 where a specific environment blocker was observed. |

Mypy errors are in `app/engine/math.py` (1), `app/services/explanation.py` (2), `app/cli/analyze.py` (4), `app/services/analysis.py` (1), `app/services/coach.py` (5), `app/api/v1/explanations.py` (8), and `app/api/v1/coach.py` (6).

## Prompt-by-prompt totals

| Prompt | DONE | PARTIAL | MISSING | UNVERIFIED | Strict | Lenient |
|---:|---:|---:|---:|---:|---:|---:|
| 0 | 7 | 2 | 0 | 2 | 63.6% | 72.7% |
| 1 | 1 | 2 | 0 | 4 | 14.3% | 28.6% |
| 2 | 0 | 1 | 0 | 7 | 0.0% | 6.2% |
| 3 | 0 | 0 | 0 | 5 | 0.0% | 0.0% |
| 4 | 0 | 1 | 0 | 5 | 0.0% | 8.3% |
| 5 | 1 | 0 | 0 | 5 | 16.7% | 16.7% |
| 6 | 1 | 1 | 0 | 6 | 12.5% | 18.8% |
| 7 | 0 | 0 | 0 | 8 | 0.0% | 0.0% |
| 8 | 0 | 0 | 0 | 6 | 0.0% | 0.0% |
| 9 | 3 | 1 | 0 | 7 | 27.3% | 31.8% |
| 10 | 1 | 2 | 0 | 7 | 10.0% | 20.0% |
| 11 | 0 | 1 | 0 | 8 | 0.0% | 5.6% |
| 12 | 0 | 1 | 0 | 6 | 0.0% | 7.1% |
| 13 | 0 | 0 | 5 | 0 | 0.0% | 0.0% |
| 14 | 0 | 0 | 6 | 0 | 0.0% | 0.0% |
| 15 | 3 | 3 | 0 | 6 | 25.0% | 37.5% |
| **Total** | **17** | **15** | **11** | **82** | **13.6%** | **19.6%** |

## Requirement status

| Requirement | Priority | Status | Evidence/gap |
|---|---|---|---|
| FR-01 | Must | UNVERIFIED | P1.1, P7.1 |
| FR-02 | Must | PARTIAL | P1.2, P1.4, P8.1, P8.2 |
| FR-03 | Must | UNVERIFIED | P1.5, P8.4 |
| FR-04 | Must | PARTIAL | P2.1, P2.5, P9.1, P10.3 |
| FR-05 | Must | PARTIAL | P2.3 |
| FR-06 | Must | UNVERIFIED | P2.4, P9.7 |
| FR-07 | Must | UNVERIFIED | P3.1, P3.2, P11.3, P11.7 |
| FR-08 | Must | UNVERIFIED | P2.2, P2.6, P10.3 |
| FR-09 | Should | UNVERIFIED | P5.3, P5.5, P14.1, P14.3, P14.5 |
| FR-10 | Should | UNVERIFIED | P5.3, P14.3 |
| FR-11 | Should | UNVERIFIED | P5.3, P5.4, P14.2, P14.4 |
| FR-12 | Must | UNVERIFIED | P4.6, P12.1, P12.2, P12.3, P12.4 |
| FR-13 | Must | PARTIAL | P4.1, P4.2, P4.4, P4.5, P12.5, P12.6 |
| FR-14 | Should | UNVERIFIED | P5.1, P5.2, P13.1, P13.2, P13.4 |
| FR-15 | Should | UNVERIFIED | P5.1, P13.2, P13.3 |
| FR-16 | Should | UNVERIFIED | P5.1, P13.4 |
| FR-17 | Should | UNVERIFIED | P3.3, P3.4, P11.8 |
| FR-18 | Must | PARTIAL | P6.1, P7.7, P10.7 |
| NFR-01 | n/a | PARTIAL | P9.4, P10.9, P15.6 |
| NFR-02 | n/a | UNVERIFIED | P8.3, P10.2, P10.4, P10.5, P11.6 |
| NFR-03 | n/a | PARTIAL | P9.6, P9.8, P9.10, P11.4 |
| NFR-04 | n/a | PARTIAL | P6.6, P7.2, P7.3, P11.1, P15.4 |
| NFR-05 | n/a | UNVERIFIED | P7.4, P7.5, P7.6, P12.1, P12.6, P15.3 |
| NFR-06 | n/a | UNVERIFIED | P15.2 |
| NFR-07 | n/a | PARTIAL | P10.6 |
| NFR-08 | n/a | UNVERIFIED | P6.1, P15.7, P15.8 |
| NFR-09 | n/a | PARTIAL | P2.6, P3.1, P11.2, P11.5 |
| NFR-10 | n/a | PARTIAL | P1.6, P2.3, P3.5, P4.3 |

## Must requirements at level 4: real engine through the product flow

| Requirement | Level-4 result | Current evidence/blocker |
|---|---|---|
| FR-01 | UNVERIFIED | No real auth/browser flow completed; DB-backed suite and Docker-backed app were unavailable. |
| FR-02 | UNVERIFIED | No real API PGN upload against the running app; DB-backed tests unrun. |
| FR-03 | UNVERIFIED | No real API game replay/browser acceptance completed. |
| FR-04 | UNVERIFIED | Real analysis pipeline not run; engine pytest stalled before test body and DB connection stalled. |
| FR-05 | UNVERIFIED | Pure score/classification unit tests passed (A05), but no stored real-engine labels end to end. |
| FR-06 | UNVERIFIED | No full analysis job run proving depth+4 critical reanalysis and persisted result. |
| FR-07 | UNVERIFIED | No end-to-end explanation job using backend analysis evidence. |
| FR-08 | UNVERIFIED | No real analysis report loaded from the backend. |
| FR-12 | UNVERIFIED | Raw Stockfish starts (A14) and pure puzzle tests pass (A05), but no backend extraction/verification job completed. |
| FR-13 | UNVERIFIED | No puzzle API/browser interaction against the real backend. |
| FR-18 | UNVERIFIED | No running API/worker health, audit, or operations flow verified end to end. |

**Level-4 verified: 0/11.** Unit tests, raw UCI startup, mock-mode browser tests, and static code inspection are not a real-engine product flow. Docker pipe access failed, the test DB connection stalled before identity confirmation, and engine pytest hung in Windows Proactor loop creation.

## Per-item acceptance matrix

The acceptance-check text below is copied from the 125-item source checklist (not replaced with a looser test). `Evidence` points to the exact command/result table above. A row without completed evidence remains UNVERIFIED.

| ID | Checklist item | Acceptance check | Result evidence | Status |
|---|---|---|---|---|
| P0.1 | AGENTS.md with the 12 rules including the flip procedure | `rg -c "Flip procedure" AGENTS.md` returns 1 | A12 | DONE |
| P0.2 | Decisions D1 to D13 | `rg -c "^D[0-9]+ " docs/DECISIONS.md` is at least 13 | A12 | DONE |
| P0.3 | OpenAPI contract exists and lints | `make lint` passes its OpenAPI lint step | A03 | DONE |
| P0.4 | Contract contains every operation in Appendix A | run the Appendix B script; it prints no MISSING lines | A12 | DONE |
| P0.5 | Typed schema generated from the contract | regenerate with the repo's script, then `git diff --exit-code frontend/src/api/schema.ts` | A20 | UNVERIFIED |
| P0.6 | One typed client is the only caller of fetch | `rg "fetch\(" frontend/src -g "!**/api/client.ts" -g "!**/*.test.*"` prints nothing | A12 | PARTIAL |
| P0.7 | MSW mocks for all eight domains, switched by `NEXT_PUBLIC_MOCK_DOMAINS` | handlers exist per domain; `rg NEXT_PUBLIC_MOCK_DOMAINS frontend` | A12 | DONE |
| P0.8 | MOCK DATA banner while any domain is mocked | smoke e2e asserts the banner text; `make e2e-mock` | A11 | UNVERIFIED |
| P0.9 | Mock-validity test (every mock response validates against the contract) | `make test` includes it and passes | A05 | DONE |
| P0.10 | Shell with navigation (Dashboard, Games, Puzzles, Learning), 404, shared loading and error components | smoke e2e clicks every nav item | A11 | PARTIAL |
| P0.11 | CI workflow: lint, typecheck, vitest, build, schema-diff check | open the file; each step present | A12 | DONE |
| P1.1 | Register, login, logout screens and a logged-out redirect (FR-01) | auth e2e passes in mock mode | A11 | UNVERIFIED |
| P1.2 | Dashboard with recent games and an upload control including the user_color choice (FR-02) | e2e uploads a PGN with each choice | A11 | PARTIAL |
| P1.3 | Mock games domain enforces the PGN rules in D6 with the final error codes (FR-02) | unit tests cover: multi-game gives MULTIPLE_GAMES; oversize; non-UTF-8; illegal move names the ply; Variant header; zero moves; FEN/SetUp accepted | A05 | DONE |
| P1.4 | Original PGN text kept byte-for-byte in the mock (FR-02) | a unit test compares input and stored text | A11 | UNVERIFIED |
| P1.5 | Game page with board, clickable move list, FEN taken from the API (FR-03) | e2e steps through 4. Qxf7# game and asserts the FEN at ply 7 | A11 | UNVERIFIED |
| P1.6 | Keyboard navigation, responsive layout, loading and error states (NFR-10) | e2e keyboard test; axe-core reports no critical or serious violations | A11 | PARTIAL |
| P1.7 | `games.spec.ts` carries no mock-only assumptions | `make e2e-mock` passes; read the file for mock-specific steps | A11 | UNVERIFIED |
| P2.1 | Start analysis, progress, failure, retry, cancel (FR-04) | e2e covers progress, failure then retry | A11 | PARTIAL |
| P2.2 | Evaluation graph with click-to-jump (FR-08) | e2e clicks the blunder point and asserts the board ply | A11 | UNVERIFIED |
| P2.3 | Label badges that use text or icon as well as colour (FR-05, NFR-10) | e2e or unit test asserts non-colour indicator | A11 | UNVERIFIED |
| P2.4 | Critical-moments list that jumps the board (FR-06) | e2e | A11 | UNVERIFIED |
| P2.5 | Best-move arrow and PV in SAN (FR-04) | e2e or component test | A11 | UNVERIFIED |
| P2.6 | Summary card and engine footer with name, version, depth, config snapshot (FR-08, NFR-09) | e2e asserts footer fields | A11 | UNVERIFIED |
| P2.7 | Hand-written realistic mock results for the two fixture games, including 1. f3 e5 2. g4 Qh4# with 2. g4 a blunder | `rg -n "Qh4" frontend/src/mocks`; e2e | A11 | UNVERIFIED |
| P2.8 | `analysis.spec.ts` passes; the failure-then-retry case is mock-driven (`[Analysis-Fail]` PGN header, ignored by a real backend) until a real-backend failure path exists, the other cases are mode-agnostic | `make e2e-mock` | A11 | UNVERIFIED |
| P3.1 | Explanation panel separating engine facts from coaching, with evidence beside it (FR-07, NFR-09) | e2e | A11 | UNVERIFIED |
| P3.2 | All four validation statuses render (valid, regenerated, fallback, failed); fallback marked as template; Retry on failed (FR-07) | e2e covers each status and Retry | A11 | UNVERIFIED |
| P3.3 | Coach chat panel with referenced moves that jump the board (FR-17) | e2e | A11 | UNVERIFIED |
| P3.4 | Insufficient-evidence state (FR-17) | e2e with an out-of-scope question | A11 | UNVERIFIED |
| P3.5 | Accessibility check on these panels (NFR-10) | axe-core clean | A11 | UNVERIFIED |
| P4.1 | Interactive board with objective line, hints, feedback, show-solution (give_up), theme tag, timer (FR-13) | e2e | A11 | UNVERIFIED |
| P4.2 | Progressive hint (theme, then from-square) recorded as hints_used (FR-13) | e2e asserts hints_used above 0 in the attempt payload | A11 | UNVERIFIED |
| P4.3 | Text-input alternative (SAN or UCI) so the flow works by keyboard (NFR-10) | keyboard-only e2e | A11 | UNVERIFIED |
| P4.4 | No solution in any response before completion (FR-13) | e2e network interception | A11 | UNVERIFIED |
| P4.5 | Multi-move puzzle with engine reply (FR-13) | e2e | A11 | PARTIAL |
| P4.6 | Generate-puzzles button on the analysis page (FR-12) | e2e | A11 | UNVERIFIED |
| P5.1 | Learning view with counts, confidence, recommendation reason, history, accuracy by theme (FR-14, FR-15, FR-16) | e2e populated state | A11 | UNVERIFIED |
| P5.2 | Honest empty state and the skipped-games note (FR-14) | e2e empty state | A11 | UNVERIFIED |
| P5.3 | Historical search box, filters, candidate chooser, import (FR-09, FR-10, FR-11) | e2e unique and same-pair paths | A11 | UNVERIFIED |
| P5.4 | Attribution badge, source metadata separate from engine analysis (FR-11) | e2e | A11 | UNVERIFIED |
| P5.5 | SOURCE_UNAVAILABLE state pointing to upload (FR-09) | e2e | A11 | UNVERIFIED |
| P5.6 | Mock dataset of five synthetic games with two between the same pair | count games in the mock data | A12 | DONE |
| P6.1 | FastAPI app with health endpoint, structured JSON logs with request IDs, contract error envelope (NFR-08, FR-18) | `make up`, then `curl -s localhost:8000/api/v1/health` returns 200 | A09 | UNVERIFIED |
| P6.2 | Migration creating every SDD section 6 table | `make migrate` on an empty database, then a test lists the tables | A09 | UNVERIFIED |
| P6.3 | Gap columns and tables: games.user_color, puzzles.owner_user_id, analysis_jobs.job_type and settings_json, historical_candidates | the same test asserts them | A09 | UNVERIFIED |
| P6.4 | Docker Compose with postgres, api, worker, frontend | `docker compose config` valid; `docker compose up -d` healthy | A13 | PARTIAL |
| P6.5 | Stockfish pinned in the worker image with checksum | `docker compose run --rm worker sh -c "echo uci \| stockfish"` prints an id name line with the pinned version | A13 | UNVERIFIED |
| P6.6 | `.env.example` and `.env.real`, no real secrets (NFR-04) | open them; secrets scan from Step 5 | A20 | UNVERIFIED |
| P6.7 | Contract-test helper validating responses against the OpenAPI file | `make test` runs a sample contract test | A20 | UNVERIFIED |
| P6.8 | CI runs backend lint and tests against a Postgres service | open the file | A12 | DONE |
| P7.1 | Register, login, logout, me endpoints (FR-01) | contract tests pass | A09 | UNVERIFIED |
| P7.2 | argon2id password hashing (NFR-04) | test asserts hash prefix `$argon2id$` | A09 | UNVERIFIED |
| P7.3 | JWT in an httpOnly SameSite=Lax cookie; Origin check on mutating requests; login rate limit (NFR-04) | tests for each | A09 | UNVERIFIED |
| P7.4 | User-scoped repository base class; other users' objects return 404 (NFR-05) | cross-user test | A09 | UNVERIFIED |
| P7.5 | Delete-my-account and export endpoints (NFR-05) | tests | A09 | UNVERIFIED |
| P7.6 | Deletion completeness test that covers every table with a user_id or owner_user_id (NFR-05) | `make test`; read the test to confirm it introspects metadata | A09 | UNVERIFIED |
| P7.7 | audit_events for register, login, failed login, logout, deletion; no secrets in logs (FR-18) | log-capture test passes | A09 | UNVERIFIED |
| P7.8 | Flip: auth | auth absent from the mock list; auth specs pass under `make e2e-mock` and `make e2e-real` | A09 | UNVERIFIED |
| P8.1 | Upload endpoint enforcing D6: size, extension and content sniffing, UTF-8, one game, standard chess, zero moves rejected (FR-02) | tests for each fixture: valid, illegal (message names ply 3), two games, non-UTF-8, oversized, Variant, zero-move; FEN/SetUp accepted | A09 | UNVERIFIED |
| P8.2 | python-chess parsing; parser errors reject; legality verified by replay; Seven Tag Roster normalized; partial dates handled (FR-02) | tests | A09 | UNVERIFIED |
| P8.3 | Original PGN stored byte-for-byte (NFR-02) | byte-equality test | A09 | UNVERIFIED |
| P8.4 | Games list and detail with ply, san, uci, fen_before, fen_after (FR-03) | FEN at every ply equals an independent chess.Board replay | A09 | UNVERIFIED |
| P8.5 | user_color accepted on upload (D11) | test | A09 | UNVERIFIED |
| P8.6 | Flip: games | games absent from the mock list; `games.spec.ts` passes unchanged in both modes | A09 | UNVERIFIED |
| P9.1 | UCI wrapper: Threads=1, Hash=64, depth limit, timeout, one restart then ENGINE_CRASH, exposes engine id name (FR-04) | engine-marked tests pass | A21 | PARTIAL |
| P9.2 | Scores normalized to White's point of view; cp and mate_in kept separate (NFR-03) | unit tests | A07 | DONE |
| P9.3 | Win-probability function and mover-view helpers named `*_for_mover` | unit tests | A07 | DONE |
| P9.4 | Each position analyzed once: N+1 engine calls for N plies (NFR-01) | counter test | A10 | UNVERIFIED |
| P9.5 | Classification with config-driven thresholds, missed_mate and allowed_mate, config snapshot stored (FR-05) | table-driven tests: Black sign flip, mate-in-3 to mate-in-5 is not a blunder, boundaries | A07 | DONE |
| P9.6 | Terminal positions handled without calling the engine (NFR-03) | checkmate and stalemate tests | A10 | UNVERIFIED |
| P9.7 | Critical moments with deeper re-analysis and only-move check (FR-06) | tests | A10 | UNVERIFIED |
| P9.8 | Known-answer engine tests: `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` gives a1a8 with mate in 1; `7k/5Q2/6K1/8/8/8/8/8 b - - 0 1` is stalemate; in `1. f3 e5 2. g4 Qh4#`, 2. g4 is a blunder with allowed_mate (NFR-03) | `pytest -m engine -rs` shows them passing, not skipped | A10 | UNVERIFIED |
| P9.9 | Golden file at depth 12 with a version-mismatch guard | golden test passes | A10 | UNVERIFIED |
| P9.10 | Every PV replays legally (NFR-03) | test passes | A10 | UNVERIFIED |
| P9.11 | CLI prints a table for a game | run it on a fixture PGN | A10 | UNVERIFIED |
| P10.1 | Database-backed queue with FOR UPDATE SKIP LOCKED and a worker heartbeat (NFR-07, D2) | `rg -n "SKIP LOCKED" backend` | A12 | DONE |
| P10.2 | States, progress per position, stale-job requeue, bounded retry; invalid PGN never retried (NFR-02) | integration tests | A09 | UNVERIFIED |
| P10.3 | Analysis endpoints: start (202), job status, retry, cancel, results (FR-04, FR-08) | contract tests | A09 | UNVERIFIED |
| P10.4 | A re-run replaces position_analyses in one transaction and never touches pgn_text (NFR-02) | test compares pgn_text hash before and after | A09 | UNVERIFIED |
| P10.5 | Crash test: worker killed mid-job, job requeued and completed (NFR-02) | passes | A09 | UNVERIFIED |
| P10.6 | Two workers never take the same job (NFR-07) | passes | A09 | UNVERIFIED |
| P10.7 | Job lifecycle and engine errors logged to audit_events and logs without secrets; health shows heartbeat age (FR-18) | tests | A09 | UNVERIFIED |
| P10.8 | End-to-end engine test: the Qxf7# fixture completes with 8 position rows | passes | A09 | UNVERIFIED |
| P10.9 | Benchmark script with seeded fallback game and a warning when not representative (NFR-01) | run it; record wall time and time per position | A14 | PARTIAL |
| P10.10 | Flip: analysis | analysis absent from the mock list; `analysis.spec.ts` passes unchanged in both modes with real Stockfish | A12 | PARTIAL |
| P11.1 | Provider interface, FakeLLMProvider, one real provider chosen by LLM_PROVIDER; timeouts and backoff; keys server-side only (NFR-04) | tests; secrets scan | A20 | UNVERIFIED |
| P11.2 | Context packet per SDD section 8 with precomputed SAN and formatted evaluation strings; free-text PGN headers excluded (NFR-09) | injection test asserts the Event header never reaches the provider | A20 | UNVERIFIED |
| P11.3 | Output schema with separate engine_facts and coaching fields (FR-07) | tests | A20 | UNVERIFIED |
| P11.4 | Validator with four checks: allowed and legal moves, numbers equal packet strings, piece-on-square claims match the FEN, no unsupported forced or mate claims (NFR-03) | adversarial tests (a) to (d) rejected, a valid output accepted | A20 | UNVERIFIED |
| P11.5 | One regeneration with errors fed back, then deterministic fallback; validation_status, model_name, prompt_version stored (NFR-09) | tests | A20 | UNVERIFIED |
| P11.6 | Explanations run as their own job type; LLM timeout leaves analysis returning 200 (NFR-02) | passes | A20 | UNVERIFIED |
| P11.7 | Explanation list and retry endpoints (FR-07) | contract tests | A20 | UNVERIFIED |
| P11.8 | Coach endpoint with deterministic context selection, validator reuse, insufficient_evidence, question treated as data (FR-17) | tests: rating question, injection question, invented move rejected | A20 | UNVERIFIED |
| P11.9 | Flip: explanations and coach | both absent from the mock list; Prompt 3 specs pass unchanged in both modes | A12 | PARTIAL |
| P12.1 | Candidate extraction from mistakes, blunders and missed mates, owned by the game's owner (FR-12, NFR-05) | tests | A09 | UNVERIFIED |
| P12.2 | Verification job per D9 with verified or rejected status and reason codes (ambiguous, not_winning, unstable, illegal_solution) (FR-12) | tests | A09 | UNVERIFIED |
| P12.3 | Known-answer cases: `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` verified with a1a8; `6k1/5ppp/8/8/8/8/1Q3PPP/R5K1 w - - 0 1` rejected as ambiguous; a drawn position rejected as not_winning (FR-12) | `pytest -m engine -rs` | A10 | UNVERIFIED |
| P12.4 | Theme detectors and difficulty as pure, tested functions (FR-12) | one known-answer FEN per detector | A09 | UNVERIFIED |
| P12.5 | Next, hint, attempts, generate endpoints (FR-13) | contract tests | A09 | UNVERIFIED |
| P12.6 | Next-puzzle response never contains solution data; unverified puzzles never served; other users' puzzles return 404 (FR-13, NFR-05) | tests assert on the full response text | A09 | UNVERIFIED |
| P12.7 | Flip: puzzles | puzzles absent from the mock list; Prompt 4 specs pass unchanged in both modes | A11 | PARTIAL |
| P13.1 | Evidence from the user's own side only; games without user_color excluded and counted (FR-14) | test that opponent mistakes are not counted | A12 | MISSING |
| P13.2 | Recency weighting and confidence n/(n+5); minimum 3 observations (FR-14, FR-15) | fixed-clock tests | A12 | MISSING |
| P13.3 | Recommender with reason citing counts and visible verified puzzles (FR-15) | tests | A12 | MISSING |
| P13.4 | Profile and progress endpoints (FR-14, FR-16) | contract tests | A12 | MISSING |
| P13.5 | Flip: learning | learning absent from the mock list; Prompt 5 learning specs pass unchanged in both modes | A12 | MISSING |
| P14.1 | SourceAdapter interface and LocalDatasetAdapter indexing HISTORICAL_PGN_DIR (FR-09) | tests | A12 | MISSING |
| P14.2 | Disabled OnlineAdapter skeleton and a `docs/SOURCES.md` template; no online source enabled (FR-11) | `rg -n -i "enabled" docs/SOURCES.md` and config check | A12 | MISSING |
| P14.3 | Resolver: name normalization, fuzzy matching, uniqueness rule, filters (FR-09, FR-10) | tests: unique, same-pair ambiguous, `Last, First` and `First Last`, no match | A12 | MISSING |
| P14.4 | Search and import endpoints; import uses the same PGN validator, stores source metadata, starts analysis (FR-11) | contract tests | A12 | MISSING |
| P14.5 | SOURCE_UNAVAILABLE with upload still working (FR-09) | test | A12 | MISSING |
| P14.6 | Flip: historical | historical absent from the mock list; Prompt 5 historical specs pass unchanged in both modes | A12 | MISSING |
| P15.1 | MSW and the MOCK DATA banner absent from production builds; mock mode still works for development | build and inspect the bundle; `make e2e-mock` | A06 | PARTIAL |
| P15.2 | Contract coverage test: every operationId has a contract test (NFR-06) | `make test` | A09 | UNVERIFIED |
| P15.3 | Route-matrix test: every ID-taking route called with another user's IDs returns 404 or 401, never 200 (NFR-05) | `make test` | A09 | UNVERIFIED |
| P15.4 | Upload-limit tests, strict CORS, rate limits (NFR-04) | tests | A09 | UNVERIFIED |
| P15.5 | pip-audit, npm audit and a secret scan in CI (NFR-04) | open the file | A12 | DONE |
| P15.6 | `docs/PERF.md` with machine specs, wall time, time per position, peak memory and the NFR-01 verdict (NFR-01) | file has real numbers; re-run the benchmark and compare | A14 | PARTIAL |
| P15.7 | Backup script and tested restore; migrations upgrade and downgrade on an empty database (NFR-08) | run the restore test | A09 | UNVERIFIED |
| P15.8 | Clean-machine script following the README (NFR-08) | run it | A13 | UNVERIFIED |
| P15.9 | Seed script and `docs/DEMO.md` per Implementation Plan section 12 | run the seed script | A09 | UNVERIFIED |
| P15.10 | `docs/TRACEABILITY.md` mapping every FR and NFR to code and test, with an honest GAP list (NFR-09) | spot-check 5 rows against the code | A12 | DONE |
| P15.11 | `docs/RELEASE_CHECKLIST.md` with evidence or HUMAN for each item (FR-18) | read it | A12 | DONE |
| P15.12 | `make test`, `make e2e-mock` and `make e2e-real` all green | run all three | A11 | PARTIAL |

## Current blockers and gaps

- MyPy currently reports 27 errors in 7 files; Ruff reports no errors.
- Backend DB-backed checks remain unverified because `chessmind_test` did not return a database identity. No DB-backed tests/migrations/seed ran.
- No engine skip/skipif markers were found. The integration run stalled at Windows Proactor initialization. With `STOCKFISH_PATH` unset, `EngineConfig.from_env()` resolves the empty value to the repository root and `validate()` returns without error (A21); the downstream subprocess behavior was not run. Raw UCI startup does not replace engine tests.
- Current frontend E2E readiness did not complete. The saved historical run is 31/32, with the multi-move pin case failing.
- Two backend TODO comments and a NotImplementedError handler remain; no test skip/xfail markers were found.
- `.env.real` has auth and games real; analysis, explanations, coach, puzzles, learning, and historical remain mocked. Learning and historical backend route/service files are absent.
- Two direct `fetch()` calls remain outside `frontend/src/api/client.ts`, both in `frontend/src/mocks/handlers.ts` (lines 83 and 282).

## Continuation point

The lowest prompt with unfinished work is **Prompt 0**. Unfinished items: P0.5, P0.6, P0.8, P0.10.
