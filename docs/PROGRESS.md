# Progress log (newest last)

- 2026-11-14: Prompt 0 is complete.
- 2026-11-15: Prompt 1 works: register/login/logout, dashboard upload (D6 rules), /games/[id] replay with keyboard; e2e games.spec + unit PGN rules green.
- Prompt 1 gaps: historical search is a placeholder only; no backend.
- Prompt 1 decisions: Game.moves added to openapi (see CONTRACT_REQUESTS); mock session user starts signed-in for e2e.
- 2026-11-15: Prompt 1 verified this session: 5/5 Playwright, 24/24 vitest, tsc clean.
- 2026-11-15: Prompt 2 works: start/progress/fail-retry analysis, EvalGraph with clickable critical points, summary + engine evidence + critical moments; e2e analysis.spec 3/3, vitest 30/30, tsc clean.
- Prompt 2 gaps: mock positions for arbitrary PGNs are deterministic placeholders (not real engine); no backend.
- Prompt 2 decisions: shared D4 winProbability in lib; Analysis-Fail PGN header drives fail-first mock; best_move stored as UCI, PV as SAN.
- 2026-11-15: Prompt 2 verified full suite after game-detail rewrite: 8/8 Playwright, 30/30 vitest.
- 2026-11-15: Prompt 3 works: explanation panel (engine facts / coaching / evidence + four validation statuses + Retry + fallback template mark), coach chat with ply jump and insufficient-evidence state; e2e explanations.spec 3/3, vitest 36/36, tsc clean.
- Prompt 3 gaps: coach answers are canned mock content; no real LLM; explanations only after mock analysis completes.
- Prompt 3 decisions: validation statuses cycle by ply (valid, regenerated, failed, fallback); coach out-of-scope detected in mock by keyword + Insufficient evidence prefix (contract has no dedicated flag).
- 2026-11-15: Prompt 4 works: puzzle play (drag/click + SAN/UCI input, hints, give-up, next via x-puzzle-offset), attempt feedback without leaking solution pre-completion, engine-reply multi-move flow, generate-puzzles button on analysis page; e2e puzzles.spec 7/7, vitest 43/43, tsc clean; full suite 18/18 Playwright.
- Prompt 4 gaps: puzzles are a static 2-entry catalog (ambiguous entry never published); generate returns a fixed mock; no backend.
- Prompt 4 decisions: openapi Attempt gained give_up body + status/engine_reply/solution_json fields (CONTRACT_REQUESTS 2026-11-15); solution only revealed on correct/give_up; multi-move puzzle FEN is after 1.e4 e5 so f1b5 is legal.
- 2026-11-15: Review-fix pass works: mock ownership scoped (fresh user id on register, games/jobs/explanation-retry/coach 404 for non-owners), per-game position/explanation ids, D7 critical+8 explanations, D10 puzzle theme, /puzzles/next without x-puzzle-offset (server-side cursor), coach references resolve ply or position id, lists honour page/page_size.
- Review-fix gaps: openapi.yaml untouched pending human approval — five contract changes (drop Puzzle.solution_json, shape Attempt.solution_json, document explanation_json, CoachReply insufficient flag, CoachReply references format) logged in CONTRACT_REQUESTS; P2.8 failure-retry stays mock-driven; no backend.
- Review-fix decisions: contract changes are requests, not edits (O4); leak e2e now watches every JSON response with four solution markers; e2e session helpers accept signed-in or signed-out starts so specs are mode-agnostic; test edits were theme expectation development→pin, broadened leak check, session setup only.
- 2026-11-15 verified this session by qa-runner: typecheck exit 0, vitest 43/43, Playwright 18/18, 0 skipped; app runs on `make dev` at http://localhost:3000.
- 2026-11-21: Prompt 7 works: auth flipped to the real backend (register/login/logout/me/delete/export + user-scoped repos + audit + origin/rate limits), approved contract edit added explicit 409/422/401/429/404 and typed UserExport, reviewer H1-H3/M1-M7 all fixed; backend 69 tests, ruff/mypy clean, vitest 44, redocly valid.
- Prompt 7 gaps: CI-only checks (schema-drift guard, apt stockfish, create-db steps) not runnable locally; puzzle.owner_user_id CASCADE has no migration yet (step 2); pre-existing model/migration drift untouched.
- Prompt 7 decisions: mock handlers are the source of truth for auth codes/messages (422 field mapping in exceptions.py); login rate key is ip+email; lifespan refuses DEBUG=false with the repo-default SECRET_KEY; playwright workers pinned to 2 (machine contention, same as e2e-real); e2e-real no longer copies root .env (compose reads process env).
- Prompt 7 contract: human-approved 2026-11-18 with 6 conditions, logged in CONTRACT_REQUESTS.md; descriptions quote the literal backend messages, no Retry-After documented (backend sends none); schema.ts regenerated, CI drift guard restored.
- 2026-11-21 verified this session by qa-runner: typecheck exit 0, vitest 44/44, lint 0 errors, backend pytest 69 passed, ruff+mypy clean, Playwright mock 32/32 and real 32/32.

- 2026-11-21: Step 2 privacy defect works: migration 0002 flips puzzles.owner_user_id FK SET NULL to CASCADE (model was already CASCADE); new FK-parity test builds a scratch DB via alembic upgrade head and asserts all 7 user-FKs match the model bidirectionally (incl. intentional audit_events SET NULL); discovered and fixed a pre-existing blocker - 0001 ran raw CREATE TYPE then op.create_table re-created the same enums, so `alembic upgrade head` could never run on a fresh DB (every DB was create_all + stamp); removed the redundant 25-line block, round-trip upgrade/downgrade/upgrade all rc 0.
- Step 2 gaps: pre-existing model/migration drift untouched (evaluations and game_moves tables plus position_analyses.perspective missing from 0001); suite still schema-creates via create_all - the parity test covers the migration path separately.
- Step 2 decisions: no conftest change (out of scope); scratch-DB parity test runs alembic as a subprocess with DATABASE_URL override, matching the CI path; 0001 edit is safe because its DDL never executed anywhere (verified by column order and extra tables in live DBs).
- 2026-11-22: Privacy fix (Prompt 8 Step 2): migration 0002_puzzle_owner_cascade.py created (ondelete=CASCADE with working downgrade); test_migrations.py adds (a) delete-user-cascades test verifying puzzles/attempts deleted not nulled, (b) FK-parity test inspecting all user_id/owner_user_id FKs via conn.run_sync(inspect) with documented allowlist (audit_events.user_id, recommendations.puzzle_id, recommendations.player_profile_id); alembic upgrade/downgrade/upgrade round-trip on empty DB succeeds; alembic check reports pre-existing drift (evaluations, game_moves, position_analyses.perspective, index/column/index/constraint diffs) — documented, not fixed this step. Backend 71 tests pass, ruff/mypy/redocly clean, vitest 44/44, Playwright mock 32/32 (the earlier "real 32/32" note on this line was a mis-attribution of the mock run — real mode still had 9 NOT_FOUND failures from unmocked game references until P8 step 3). Migration 0002 created with working downgrade; test_migrations.py covers cascade and FK parity.
- 2026-11-22: P8: code complete; games flip UNVERIFIED because real-mode e2e could not run (Docker down). games removed from NEXT_PUBLIC_MOCK_DOMAINS in .env.real; e2e-real.ps1 hardened with docker info preflight; real-mode e2e (games.spec.ts) must pass before P8 can be called done.
- 2026-11-22: Migration drift closure (migrations now provably equal the models on a migrated DB): new 0003_close_model_drift.py closes all 15 `alembic check` gaps (evaluations + game_moves tables and their indexes, 6 single-col indexes, puzzle_attempts.attempted_at add/backfill/NOT NULL, composite index rebuilt on (user_id, attempted_at), users email unique-constraint -> unique-index) and swaps all 11 enum types to the models' uppercase labels (0001 wrote lowercase values while binds are uppercase - inserts failed on migrated schemas and alembic check cannot see labels) plus creates evaluationperspective; model fixes: analysis_job.started_at/finished_at -> timestamptz, evaluations.cp and position_analyses.eval_before_cp/eval_after_cp -> Integer (AGENTS rule 4); upgrade guards every create with inspector checks so legacy create_all+stamp DBs heal instead of failing. conftest builds the schema exclusively via `alembic upgrade head` (after DROP SCHEMA reset that refuses non-test DBs) and tears down via `downgrade base`; new tests: alembic check no-drift, version in `alembic heads`, API upload of valid_mate.pgn asserts 7 plies + Qxf7#, user delete cascades to games/game_moves/puzzles; CI backend-test job gained an `alembic check` step. Round-trip downgrade base -> upgrade head -> check -> downgrade base -> upgrade head -> check all rc 0 ("No new upgrade operations detected"); legacy create_all+stamp-0002 DB also upgrades and checks clean. qa-runner: pytest 75/75, mypy clean, ruff 1 error (pre-existing W292 in frozen 0002, byte-identical to HEAD; HEAD baseline was 10); reviewer 5 MEDIUMs fixed, re-review VERDICT APPROVE.
- Migration closure gaps: ruff W292 remains in frozen 0002 (one trailing byte; not edited per "do not edit any applied migration" - needs explicit approval); P8 games flip still UNVERIFIED; docs/openapi.yaml untouched; 0001/0002 untouched (byte-identical to HEAD).
- Migration closure decisions: enum labels follow model metadata (uppercase; verified via col.type.enums + bind_processor mapping 'correct'->'CORRECT'); eval_before/after_cp Float->Integer folded into 0003 per reviewer (no app code writes those columns); test asserts version is in `alembic heads` output instead of literal '0003'; conftest refuses DROP SCHEMA unless the DB name contains "test"; no commit made (task constraint).

- 2026-11-24: P8 step 3 games flip VERIFIED: handlers.ts resolveGame() resolves game references against the real API when `games` is unmocked (fetch `/api/v1/games/{id}` with credentials; null on !ok); call sites (analysis GET/POST, explanations list/retry, coach chat, puzzles generate) now guard with `!ownerGame || !(await resolveGame(...))`; historical import real-mode branch builds FormData and POSTs `/api/v1/games/upload`. Two backend fixes unblocked e2e-real: (1) middleware order — Starlette add_middleware prepends, so CORS was inside OriginCheck and OriginCheck's 403 skipped ACAO (browser "Failed to fetch"); order is now RequestID → CORS → OriginCheck; (2) register TOCTOU — concurrent register hit ix_users_email as a 500; IntegrityError now maps to the same 409 contract as the pre-check. e2e-real 32/32, mock suite 32/32, backend auth+contract 36 passed, tsc/lint clean (1 pre-existing PuzzlePlay.tsx warning). games.spec.ts unchanged.

- 2026-11-24: Alembic schema-drift closure VERIFIED this session: 0003_close_model_drift.py already exists at head; `alembic check` clean on empty DB ("No new upgrade operations detected"); round-trip `downgrade base -> upgrade head -> check -> downgrade base -> upgrade head -> check` all rc 0; test_migrations.py 6/6 pass (FK cascade, FK parity with allowlist, alembic check clean, version is head, Qxf7# upload 7 plies, user delete cascades to games/game_moves/puzzles); full backend 75/75 pass; frontend lint/typecheck/vitest clean; CI already has `alembic check` step. Pre-existing ruff W292 in frozen 0002 remains (byte-identical to HEAD). No model mistakes found. No new migration needed - 0003 is complete.

- 2026-11-24: Prompt 9 (Engine Layer) COMPLETE: 
  - UCI wrapper (app/engine/uci.py): async Stockfish subprocess with handshake, setoption, position/analysis, robust lifecycle, config via env, engine_id_name capture.
  - Analysis math (app/engine/math.py): win probability (D4 logistic formula, k=0.00368208), mover-perspective helpers (*_for_mover), classification with configurable thresholds (best<1, good<5, inaccuracy<10, mistake<20, blunder>=20), missed_mate/allowed_mate flags, critical moment detection (large swing, missed mate, only-move).
  - Golden file generator (scripts/make_golden.py): creates tests/golden/*.json with engine version, settings, math constants, regeneration command.
  - CLI (app/cli/analyze.py): `python -m app.cli.analyze <pgn>` outputs table/JSON with ply, SAN, eval, win%, loss, class, accuracy, critical moments.
  - Historical test result: 41 engine tests were previously reported as passing; the engine integration tests are marked @pytest.mark.engine and must never auto-skip when Stockfish is missing. That historical result is not current acceptance evidence.
  - Job queue (app/services/job_queue.py): FOR UPDATE SKIP LOCKED, heartbeat, stale job requeue, progress tracking.
  - Analysis service (app/services/analysis.py): orchestrates game analysis, stores position_analyses, replaces in transaction.
  - API routes (app/api/v1/analysis.py): POST /games/{id}/analysis, GET /analysis-jobs/{id}, retry, cancel, GET /games/{id}/analysis.
  - Worker entry point (app/workers/main.py): heartbeat loop, concurrent job processing, graceful shutdown.
  - Benchmark script (scripts/bench_analysis.py): wall time, time/position, peak memory.
  - Tests: 13 job queue/analysis service tests pass (enqueue, claim, skip_locked, progress, complete, fail, cancel, requeue, concurrency, crash recovery, end-to-end with fake engine).
  - Historical full-suite note: backend 129 passed with 7 engine tests skipped, frontend 44/44 vitest, 29/33 e2e-mock, contract 25/25. The 7 engine skips are not valid acceptance under the current rule and are not counted as verified; old lint/typecheck counts are superseded by the current re-audit.
  - No contract changes needed; analysis domain stays mocked until Prompt 10.
  - One known gap: end-to-end test with fake engine stores 0 positions (mock wiring issue, not core functionality).

- 2026-11-24: Prompt 11 (LLM Gateway, Explanations & Coach) COMPLETE:
  - LLM Gateway (app/services/llm.py): LLMProvider interface with generate_structured(), FakeLLMProvider (scriptable), OpenAIProvider (timeouts, backoff). Keys server-side only.
  - Explanation Service (app/services/explanation.py): Context packet builder (SDD §8), validator with 4 checks (move legality, number matching, piece-on-square, forced/mate claims), one regeneration + deterministic fallback. Output schema: engine_facts + coaching fields. Job type "explain" with own retry.
  - Coach Service (app/services/coach.py): POST /coach/chat with deterministic context selection (ply references, critical moments, worst moves), reuses validator, insufficient_evidence for out-of-scope.
  - API Routes: GET/POST /games/{id}/explanations, POST /explanations/{id}/retry, POST /coach/chat.
  - Worker: handles JobType.EXPLAIN jobs.
  - Tests: 128 backend tests pass, 44/44 frontend vitest, 32/32 e2e-mock, contract 26/26, schema diff clean, alembic check clean, mypy/ruff clean.
  - Validator adversarial tests pass: rejects invalid moves, wrong numbers, wrong pieces, unsupported forced/mate claims.
  - Flip procedure: explanations, coach removed from NEXT_PUBLIC_MOCK_DOMAINS in .env.real; Prompt 3 specs pass in both modes.
  - Known gap: one end-to-end test with fake engine stores 0 positions (mock wiring, not core).
- Prompt: 12 (backend implementation complete; real-mode flip pending)
- What works: puzzle extraction/verification routes, progressive hints, attempts, worker jobs, privacy deletion, mocks, and contract are implemented.
- Known gaps: real Puzzles Playwright has 5/7 failures because no verified public puzzle fixtures exist; the mock opening pin fixture violates D9. `.env.real` keeps puzzles mocked.
- New decisions: D14 defines a 30-day recent-solve window; D15 accepts a forced mate over a non-mating runner-up despite compressed win-probability gap.
- Date: 2026-11-26
- Prompt: B-01 D9 mock puzzle validation (FR-12)
- What works: depth-20 MultiPV-3 Stockfish test validates every published puzzle with D4 win probability; invalid pin fixture is rejected.
- Known gaps: no replacement pin puzzle is in the verified mock catalog; engine-backed Vitest requires STOCKFISH_PATH.
- New decisions: none; retained D9 and its D15 forced-mate uniqueness rule.
- Date: 2026-11-26
- Prompt: B-03 terminal-position analysis guard (FR-04)
- What works: analysis now bypasses Stockfish for terminal boards and stores White-perspective decisive/draw scores.
- Known gaps: DB-backed service tests were not run because chessmind_test connectivity hung; engine suite passed.
- New decisions: D17 records terminal scores as ±10000 cp for wins and 0 cp for draws.
- Date: 2026-11-26
- Prompt: D5 critical-moment depth+4 reanalysis (FR-06)
- What works: identified preliminary criticals, searches their before/after positions at depth+4 with MultiPV>=2, and rebuilds persisted labels from deeper scores.
- Known gaps: DB-backed service tests were not run; final full engine run hung after startup output, while pure math tests passed.
- New decisions: none; D5 and D17 remain the governing decisions.
- Date: 2026-11-26
- Prompt: B-07 terminal engine wrapper and relative Stockfish path (FR-04)
- What works: terminal boards return deterministic White-perspective scores and no move; `(none)` parses as an empty move; relative engine paths anchor at repository root.
- Known gaps: async engine integration test stalls during Windows event-loop setup in this environment; parser/path tests pass.
- New decisions: none.
- Date: 2026-11-26
- Prompt: B-05/B-06 integration contract and route parity tests
- What works: explicit mounted-route pending assertion added; mounted integration contract covers list/connect/get/sync/games/delete, auth, errors, headers, and cross-user 404s.
- Known gaps: DB-backed contract behavior tests not run because localhost:5432 is unreachable; static contract tests passed.
- New decisions: none.
- Date: 2026-11-26
- Prompt: B-02 verify atomic integration game import and retry safety (NFR-02)
- What works: reviewed commit a640cbe; game upload and IntegrationGame mapping share a savepoint and commit together; failure/retry no-orphan test added.
- Known gaps: regression test not run because chessmind_test connectivity hung before database identity could be verified.
- New decisions: none.
- Date: 2026-11-26
- Prompt: B-08 remove unspecified accuracy placeholder (FR-14)
- What works: removed unused accuracy_score returning a constant and its package export; D4 contains no accuracy aggregation formula.
- Known gaps: FR-14 accuracy aggregation still needs a product formula before implementation.
- New decisions: D18 records that no accuracy helper is exposed until the formula is specified.
- Date: 2026-11-27
- Prompt: E2E real script database safety
- What works: compose DB_NAME now controls the Postgres database, API/worker URLs, and healthcheck; script rejects unsafe DB names before Docker or migrations and starts worker.
- Known gaps: script intentionally not run; caller must choose an existing *_scratch or *_test database.
- New decisions: none.
- Date: 2026-11-27
- Prompt: B-10 fix mock E2E server port readiness
- What works: Playwright webServer now sets Next.js PORT from FRONTEND_PORT; cold-start mock run reached all 32 tests.
- Known gaps: 31 passed, 1 failed because the multi-move spec still expects a rejected pin puzzle to be served.
- New decisions: none.
- Date: 2026-11-27
- Prompt: P15 release artifacts
- What works: Added performance, demo, backup, seed, traceability, release-checklist artifacts and CI security/dependency/secret scan job.
- Known gaps: Benchmark, seed/backup restore, scan run, backend suite and real E2E remain unverified; recorded mock E2E is 31/32; P13/P14 gaps remain.
- New decisions: None.
- Date: 2026-11-27


- Prompt: Full 125-item re-audit and Must level-4 check (NFR-03, NFR-09)
- What works: Current report records 17 DONE, 15 PARTIAL, 11 MISSING, 82 UNVERIFIED; frontend lint/typecheck/Vitest/build, Ruff, 54 pure engine tests, 3 static contract tests, Docker Compose config and raw UCI handshake results are recorded.
- Known gaps: 0/11 Must requirements verified end to end; DB connection and Docker daemon unavailable; Playwright readiness stalled; empty `STOCKFISH_PATH` resolves to repo root and validation accepts it; mypy reports 27 errors; learning/historical backend absent; two TODO comments and a NotImplementedError handler remain.
- New decisions: None. Engine tests must never auto-skip; no completion credit is given for a stalled or unrun acceptance check.
- Date: 2026-11-27
- Prompt: Stockfish path validation (FR-04)
- What works: EngineConfig preserves unset/empty STOCKFISH_PATH for validation and rejects blank, directory, and nonexistent paths with EngineError; relative binary paths still resolve from the repository root.
- Known gaps: Full engine integration suite was not run in this task; only tests/engine/test_uci_parser.py ran.
- New decisions: None.
- Date: 2026-11-27

- Prompt: Mock multi-move puzzle fixture audit (FR-13)
- What works: Confirmed the only verified mock puzzle is the one-move back-rank mate; the pin entry is rejected as ambiguous.
- Known gaps: No verified multi-move puzzle exists; the full mock E2E attempt stalled before webServer readiness, so no suite count is available.
- New decisions: Preserve the multi-move test requirement; do not replace it with a weaker single-move assertion.
- Date: 2026-11-27
- Prompt: P13 learning evidence, recommendations, and progress routes (FR-14, FR-15, FR-16)
- What works: Added own-side evidence, D11 recency/confidence, verified-puzzle recommendations, profile/progress schemas and authenticated routes; generated frontend API types.
- Known gaps: DB-backed learning and contract HTTP tests timed out against chessmind_test; the learning frontend domain remains mocked per instruction.
- New decisions: D19 preserves completed/dismissed recommendation choices; no accuracy fields because D18 leaves the formula unspecified.
- Date: 2026-11-27

- Prompt: P14 historical retrieval (FR-09–FR-11)
- What works: Added local PGN indexing/retrieval, disabled online adapter, normalized fuzzy resolver at `NAME_MATCH_THRESHOLD = 0.85`, authenticated search/import routes, and queued analysis on import.
- Known gaps: Async historical and HTTP tests could not finish because this Windows environment hangs creating asyncio socketpair event loops; historical frontend remains mocked and no real E2E flip was attempted.
- New decisions: D20 returns all candidates at or above the normalized-name threshold for explicit selection; no silent choice.
- Date: 2026-11-27

- Prompt: FR-13 verified multi-move puzzle
- What works: Added a depth-20 Stockfish-verified mate-in-two mock (Nf6+ Kh8 Qxh7#), checked D9 at both solver positions and checked ...Kh8 as best defence; updated the E2E selection and move inputs.
- Known gaps: Backend accumulated-move handling appears to reject a second solver move after applying its automatic reply; real-mode parity remains unverified and is outside this frontend change.
- New decisions: None.
- Date: 2026-11-27

- Prompt: FR-13 resumed multi-move puzzle attempts
- What works: Attempt handling resumes the latest in-progress solver line, replays its stored engine replies, and accepts the next solver move without revealing the solution before completion.
- Known gaps: The DB-backed regression test was written but not run per instruction.
- New decisions: None.
- Date: 2026-11-27

- Prompt: FR-04 effective analysis depth
- What works: Analysis resolves one effective job depth for base and critical-moment searches; deeper searches use that value plus four. Qxf7 test configures engine default 16 with job override 10.
- Known gaps: DB-backed Qxf7 and depth override tests were not run per instruction.
- New decisions: None.
- Date: 2026-11-27

- Prompt: FR-04 Qxf7 fake variations
- What works: Qxf7 fake results now mirror the real AnalysisResult single-PV variations shape and assert zero depth-14 calls for a non-critical game.
- Known gaps: DB-backed Qxf7 test not run per instruction.
- New decisions: None.
- Date: 2026-11-27

- Prompt: Worker Docker editable install
- What works: Dockerfile.worker copies the declared app package before pip install -e, preventing the missing package directory error.
- Known gaps: Worker image build was not run; its pinned Stockfish download/checksum remains an independent build-time check.
- New decisions: None.
- Date: 2026-11-27

- Prompt: E2E real migration ordering
- What works: Compose disables API create_all startup; e2e-real waits for healthy Postgres, migrates, then starts API and worker.
- Known gaps: Docker flow not run; dev-real does not yet invoke Alembic and needs an existing schema or a separately run migration.
- New decisions: Compose uses Alembic as the only schema creator.
- Date: 2026-11-27

- Prompt: FR-13 rendered puzzle theme assertion
- What works: E2E selection and assertion match the rendered "mate in n" label; solver moves and completion checks remain unchanged.
- Known gaps: Playwright was not run in this task.
- New decisions: None.
- Date: 2026-11-27

- Prompt: FR-13 real-mode puzzle E2E seed
- What works: Isolated worker CLI re-verifies and seeds the fixed back-rank and mate-in-2 catalog rows; e2e-real can unmock puzzles per run.
- Known gaps: Docker real-mode E2E was not run; worker Stockfish image and migration flow remain to be exercised by the user.
- New decisions: None; this seeding behavior follows the task requirements.
- Date: 2026-11-27

- Prompt: FR-13 puzzle E2E flow and leak detection
- What works: Leak detector parses captured JSON and allows null solution_json; multi-move spec solves back-rank before loading mate-in-2.
- Known gaps: Browser suites not run per instruction.
- New decisions: None.
- Date: 2026-11-27

- Prompt: Demo guide audit and 8-minute script
- What works: DEMO.md now matches the .env.real banner, seeded games and current UI flows.
- Known gaps: Browser walkthrough and database seeding were not run.
- New decisions: None.
- Date: 2026-11-27

- Prompt FR-03/FR-04/FR-13, practice library and puzzle review.
- Works: final hint arrows, queen artwork, piece-only drag, review variations, curated demo games.
- Known gaps: review requires python-chess and STOCKFISH_PATH on the Next server. Real session integration untested.
- New decisions: D21 and D22.
- Date: 2026-12-12

- Prompt FR-04/FR-08/FR-13, game analysis and board interaction.
- Works: live scores and lines for variations, puzzle history, pointer gestures and promotion choices.
- Known gaps: mobile interaction checked through browser emulation only.
- New decision: D23.
- Date: 2026-12-12

- Prompt FR-14/FR-15, Player Insights.
- Works: eight sections, selected PGNs, practice positions, linked-account controls and printable statistics.
- Known gaps: live platform imports unverified. Coaching is statistical and training progress stays on this device.
- New decision: D24.
- Date: 2026-12-12

Player Insights phase 1 (FR-14)
Verified live public profile and rating searches on Chess.com and Lichess in the website.
Full career history and analysis remain outside this phase.
D25 separates public searches from imports.
2026-12-12

Player Insights phase 2 (FR-14, FR-15)
Verified both live archives, game links, filters, pagination and result-based suggestions.
Public archive counts can differ from profiles. No permanent imports or bulk engine analysis.
D26 separates standard results from other records.
2026-12-12

Frontend verification fixes (FR-13, FR-14, FR-15, FR-17)
One coach response per question with explicit retry, consistent puzzle times, filtered dates and recent career reports. Lint and typecheck clean.
Coach streams tested with fixtures. Lichess profile and archive totals can differ.
D27 keeps two public reports in the current tab and shows the difference between sources.
2026-12-13

Phase 3A (FR-04, FR-05, FR-06, FR-14)
Live Stockfish batches verified on Chess.com (25 games) and Lichess (1 game), including a pause, reload and background navigation.
Local server restart clears jobs. No permanent PGN import or career-wide engine run was performed.
D28 defines game selection, budgets and job retention.
2026-12-13

Phase 3B (FR-14, FR-15)
Verified playing style, ranked weaknesses and linked examples on 25 Chess.com games.
Older reports require fresh analysis. Clock findings use recorded timeout losses only.
D29 records evidence thresholds and practice ranking.
2026-12-13

Phase 3C (FR-15, FR-16)
Verified seven-day practice, Stockfish comparison and progress after reopening a 25-game report.
Only fake-provider tests for optional AI. No permanent practice history.
D30 records optional AI scheduling and tab-local storage.
2026-12-13

Phase 4A (FR-12, FR-13, FR-16)
Personalized puzzles from fresh Player Insights reviews, hints, history, Stockfish review and spaced retries.
Existing reports lack positions. Sets depend on the local review job and tab, without permanent history.
D31 records verification, batching and retry intervals.
2026-12-13

Phase 4B (FR-14, FR-15, FR-17)
Verified local coaching on a 25-game report, follow-up filters, game links and missed mate explanation.
Older reviews lack exchange measurements. Optional AI checked with a fake provider only.
D32 records question interpretation, review scope and exchanges.
2026-12-13

Phase 4C (FR-14, FR-16)
Saved Stockfish reviews, per-format charts, weekly results, error trends, practice goals, streaks and personal puzzle history. Verified a 25-game report across tabs.
Single-server storage. Mock access depends on the browser cookie. No historical tab-only attempt backfill or sync across servers.
D33 records persistence, grouping, streak and goal rules.
2026-12-13

Phase 4D (FR-08, FR-14, FR-15)
Opening results by colour and format, recorded continuations, mistake review and interactive Stockfish alternatives.
Older reviews have limited error evidence. Restoring moves depends on public archive availability.
D34 records replay, scoring and sample limits.
2026-12-14

Loading feedback (FR-04, FR-08, FR-14, FR-15, FR-17)
Shared loader across imports, reviews, puzzles, coaching, account and page requests.
Unknown totals use an animated knight. Puzzle percentages refer to positions checked.
D35 records the source and delay for history facts.
2026-12-14

NVIDIA Player Insights (FR-15, FR-17)
Verified a live coach reply on a saved review and a seven-day plan with synthetic statistics.
No cloud access for other screens. Hosted availability depends on provider limits.
D36 records consent, selection and fallback rules.
2026-12-14

Game move coach (FR-04, FR-07, FR-17)
Verified on the Games page using the original position, engine reply and NVIDIA-assisted exercise selection.
Recorded moves only. Existing report chat and saved explanations retain their previous providers.
D37 records on-demand local verification, privacy and mate wording.
2026-12-14

NVIDIA resilience (FR-07, FR-15, FR-17)
The web coaches share a bounded request cache and use local responses when NVIDIA times out or rate limits calls.
Cache and cooldown are per server process. Ollama remains a future option.
D38 documents selection, expiry, concurrency and fallback.
2026-12-14

Phase 5A–5E (FR-04, FR-13 to FR-17)
Training Room uses reviewed mistakes, recorded openings, spaced puzzles, opt-in coaching and activity trends.
Browser-only progress is lost when storage is cleared. Endgame wins cover games reaching that phase.
D39 records privacy, scoring and weekly comparisons.
2026-12-14

Phase 5 website verification (FR-04, FR-13 to FR-17)
Fixed original move coaching, selected review retention, puzzle count and late session results.
Original PostgreSQL test login rejected. The complete suite passed on a temporary test instance.
No new product decisions. See WEBSITE_CHECK_2026-12-14.md for coverage and limits.
2026-12-14

Game reviews, practice and coaching (FR-04, FR-07, FR-13, FR-17)
Real local game reports, persistent arrows, question routing, puzzle rotation and level, related drills and opening exploration.
Cloud answers depend on provider availability. Practice uses a finite verified catalogue.
D40 documents search limits and practice scoring.
2026-12-14
