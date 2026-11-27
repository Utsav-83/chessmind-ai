# Requirement traceability

Source checklist: `docs/PROJECT_STATUS.md` (125 P0–P15 checklist items).

## Evidence rule

`VERIFIED (mock E2E)` is used only where the saved `frontend/e2e-mock-run.txt` contains a passing test that directly exercises the listed behavior. `PARTIAL` means the saved run covers only part of the checklist item. `FAILED` records a failing test. `MISSING` means the inspected backend implementation file/route is absent. All other items are `UNVERIFIED`; code presence or progress notes alone do not prove a test passed.

Recorded test evidence available while preparing this matrix: `frontend/e2e-mock-run.txt` reports 31 passed and 1 failed out of 32 mock Playwright tests. No backend suite, CI scan, or real-mode test output is recorded alongside it.

## Requirement index

| Requirement | Checklist items | Code evidence source | Test evidence source | Current status |
|---|---|---|---|---|
| FR-01 | P1.1, P7.1 | See item rows below | See item rows below | See item statuses below |
| FR-02 | P1.2, P1.3, P1.4, P8.1, P8.2 | See item rows below | See item rows below | See item statuses below |
| FR-03 | P1.5, P8.4 | See item rows below | See item rows below | See item statuses below |
| FR-04 | P2.1, P2.5, P9.1, P10.3 | See item rows below | See item rows below | See item statuses below |
| FR-05 | P2.3, P9.5 | See item rows below | See item rows below | See item statuses below |
| FR-06 | P2.4, P9.7 | See item rows below | See item rows below | See item statuses below |
| FR-07 | P3.1, P3.2, P11.3, P11.7 | See item rows below | See item rows below | See item statuses below |
| FR-08 | P2.2, P2.6, P10.3 | See item rows below | See item rows below | See item statuses below |
| FR-09 | P5.3, P5.5, P14.1, P14.3, P14.5 | See item rows below | See item rows below | See item statuses below |
| FR-10 | P5.3, P14.3 | See item rows below | See item rows below | See item statuses below |
| FR-11 | P5.3, P5.4, P14.2, P14.4 | See item rows below | See item rows below | See item statuses below |
| FR-12 | P4.6, P12.1, P12.2, P12.3, P12.4 | See item rows below | See item rows below | See item statuses below |
| FR-13 | P4.1, P4.2, P4.4, P4.5, P12.5, P12.6 | See item rows below | See item rows below | See item statuses below |
| FR-14 | P5.1, P5.2, P13.1, P13.2, P13.4 | See item rows below | See item rows below | See item statuses below |
| FR-15 | P5.1, P13.2, P13.3 | See item rows below | See item rows below | See item statuses below |
| FR-16 | P5.1, P13.4 | See item rows below | See item rows below | See item statuses below |
| FR-17 | P3.3, P3.4, P11.8 | See item rows below | See item rows below | See item statuses below |
| FR-18 | P6.1, P7.7, P10.7, P15.11 | See item rows below | See item rows below | See item statuses below |
| NFR-01 | P9.4, P10.9, P15.6 | See item rows below | See item rows below | See item statuses below |
| NFR-02 | P8.3, P10.2, P10.4, P10.5, P11.6 | See item rows below | See item rows below | See item statuses below |
| NFR-03 | P9.2, P9.6, P9.8, P9.10, P11.4 | See item rows below | See item rows below | See item statuses below |
| NFR-04 | P6.6, P7.2, P7.3, P11.1, P15.4, P15.5 | See item rows below | See item rows below | See item statuses below |
| NFR-05 | P7.4, P7.5, P7.6, P12.1, P12.6, P15.3 | See item rows below | See item rows below | See item statuses below |
| NFR-06 | P15.2 | See item rows below | See item rows below | See item statuses below |
| NFR-07 | P10.1, P10.6 | See item rows below | See item rows below | See item statuses below |
| NFR-08 | P6.1, P15.7, P15.8 | See item rows below | See item rows below | See item statuses below |
| NFR-09 | P2.6, P3.1, P11.2, P11.5, P15.10 | See item rows below | See item rows below | See item statuses below |
| NFR-10 | P1.6, P2.3, P3.5, P4.3 | See item rows below | See item rows below | See item statuses below |

## Checklist-to-code-and-test matrix

The `Code evidence` and `Required test` columns reproduce the evidence and verification targets from the source checklist. The `Recorded evidence` column distinguishes actual saved test output from an intended test command.

| Item | Requirement(s) | Deliverable | Code evidence | Required test | Recorded evidence | Status |
|---|---|---|---|---|---|---|
| P0.1 | — | AGENTS.md with the 12 rules including the flip procedure | `AGENTS.md` | `rg -c "Flip procedure" AGENTS.md` returns 1 | No recorded test output proving this item. | UNVERIFIED |
| P0.2 | — | Decisions D1 to D13 | `docs/DECISIONS.md` | `rg -c "^D[0-9]+ " docs/DECISIONS.md` is at least 13 | No recorded test output proving this item. | UNVERIFIED |
| P0.3 | — | OpenAPI contract exists and lints | `docs/openapi.yaml` | `make lint` passes its OpenAPI lint step | No recorded test output proving this item. | UNVERIFIED |
| P0.4 | — | Contract contains every operation in Appendix A | `docs/openapi.yaml` | run the Appendix B script; it prints no MISSING lines | No recorded test output proving this item. | UNVERIFIED |
| P0.5 | — | Typed schema generated from the contract | `frontend/src/api/schema.ts` | regenerate with the repo's script, then `git diff --exit-code frontend/src/api/schema.ts` | No recorded test output proving this item. | UNVERIFIED |
| P0.6 | — | One typed client is the only caller of fetch | `frontend/src/api/client.ts` | `rg "fetch\(" frontend/src -g "!**/api/client.ts" -g "!**/*.test.*"` prints nothing | No recorded test output proving this item. | UNVERIFIED |
| P0.7 | — | MSW mocks for all eight domains, switched by `NEXT_PUBLIC_MOCK_DOMAINS` | `frontend/src/mocks/` | handlers exist per domain; `rg NEXT_PUBLIC_MOCK_DOMAINS frontend` | No recorded test output proving this item. | UNVERIFIED |
| P0.8 | — | MOCK DATA banner while any domain is mocked | frontend layout | smoke e2e asserts the banner text; `make e2e-mock` | No recorded test output proving this item. | UNVERIFIED |
| P0.9 | — | Mock-validity test (every mock response validates against the contract) | frontend tests | `make test` includes it and passes | No recorded test output proving this item. | UNVERIFIED |
| P0.10 | — | Shell with navigation (Dashboard, Games, Puzzles, Learning), 404, shared loading and error components | `frontend/src/app` | smoke e2e clicks every nav item | `frontend/e2e-mock-run.txt` — navigation test passed; 404/loading/error coverage not proved | PARTIAL |
| P0.11 | — | CI workflow: lint, typecheck, vitest, build, schema-diff check | `.github/workflows/` | open the file; each step present | No recorded test output proving this item. | UNVERIFIED |
| P1.1 | FR-01 | Register, login, logout screens and a logged-out redirect (FR-01) | auth pages and layout guard | auth e2e passes in mock mode | No recorded test output proving this item. | UNVERIFIED |
| P1.2 | FR-02 | Dashboard with recent games and an upload control including the user_color choice (FR-02) | dashboard page | e2e uploads a PGN with each choice | `frontend/e2e-mock-run.txt` — upload flow passed; each user_color choice not proved | PARTIAL |
| P1.3 | FR-02 | Mock games domain enforces the PGN rules in D6 with the final error codes (FR-02) | `frontend/src/mocks/` games handler | unit tests cover: multi-game gives MULTIPLE_GAMES; oversize; non-UTF-8; illegal move names the ply; Variant header; zero moves; FEN/SetUp accepted | `frontend/e2e-mock-run.txt` — illegal-ply and multi-game cases passed; remaining PGN rules unproved | PARTIAL |
| P1.4 | FR-02 | Original PGN text kept byte-for-byte in the mock (FR-02) | mock store | a unit test compares input and stored text | No recorded test output proving this item. | UNVERIFIED |
| P1.5 | FR-03 | Game page with board, clickable move list, FEN taken from the API (FR-03) | `frontend/src/app/games/` | e2e steps through 4. Qxf7# game and asserts the FEN at ply 7 | `frontend/e2e-mock-run.txt` — games.spec.ts: register, upload, replay all plies, FEN at final ply | VERIFIED (mock E2E) |
| P1.6 | NFR-10 | Keyboard navigation, responsive layout, loading and error states (NFR-10) | game page | e2e keyboard test; axe-core reports no critical or serious violations | `frontend/e2e-mock-run.txt` — keyboard and axe checks passed; responsive/loading/error checks unproved | PARTIAL |
| P1.7 | — | `games.spec.ts` carries no mock-only assumptions | `frontend/e2e/games.spec.ts` | `make e2e-mock` passes; read the file for mock-specific steps | No recorded test output proving this item. | UNVERIFIED |
| P2.1 | FR-04 | Start analysis, progress, failure, retry, cancel (FR-04) | analysis UI and mock job | e2e covers progress, failure then retry | `frontend/e2e-mock-run.txt` — progress and failure/retry passed; cancel not proved | PARTIAL |
| P2.2 | FR-08 | Evaluation graph with click-to-jump (FR-08) | graph component | e2e clicks the blunder point and asserts the board ply | `frontend/e2e-mock-run.txt` — analysis.spec.ts: start analysis, graph click, board jump | VERIFIED (mock E2E) |
| P2.3 | FR-05, NFR-10 | Label badges that use text or icon as well as colour (FR-05, NFR-10) | move list component | e2e or unit test asserts non-colour indicator | No recorded test output proving this item. | UNVERIFIED |
| P2.4 | FR-06 | Critical-moments list that jumps the board (FR-06) | report page | e2e | No recorded test output proving this item. | UNVERIFIED |
| P2.5 | FR-04 | Best-move arrow and PV in SAN (FR-04) | board component | e2e or component test | No recorded test output proving this item. | UNVERIFIED |
| P2.6 | FR-08, NFR-09 | Summary card and engine footer with name, version, depth, config snapshot (FR-08, NFR-09) | report page | e2e asserts footer fields | No recorded test output proving this item. | UNVERIFIED |
| P2.7 | — | Hand-written realistic mock results for the two fixture games, including 1. f3 e5 2. g4 Qh4# with 2. g4 a blunder | mock analysis data | `rg -n "Qh4" frontend/src/mocks`; e2e | No recorded test output proving this item. | UNVERIFIED |
| P2.8 | — | `analysis.spec.ts` passes; the failure-then-retry case is mock-driven (`[Analysis-Fail]` PGN header, ignored by a real backend) until a real-backend failure path exists, the other cases are mode-agnostic | `frontend/e2e/analysis.spec.ts` | `make e2e-mock` | `frontend/e2e-mock-run.txt` — all three analysis.spec.ts tests passed in mock mode | VERIFIED (mock E2E) |
| P3.1 | FR-07, NFR-09 | Explanation panel separating engine facts from coaching, with evidence beside it (FR-07, NFR-09) | explanation component | e2e | No recorded test output proving this item. | UNVERIFIED |
| P3.2 | FR-07 | All four validation statuses render (valid, regenerated, fallback, failed); fallback marked as template; Retry on failed (FR-07) | explanation component and mock | e2e covers each status and Retry | `frontend/e2e-mock-run.txt` — explanations.spec.ts: validation statuses and retry | VERIFIED (mock E2E) |
| P3.3 | FR-17 | Coach chat panel with referenced moves that jump the board (FR-17) | coach component | e2e | `frontend/e2e-mock-run.txt` — explanations.spec.ts: coach reference jump | VERIFIED (mock E2E) |
| P3.4 | FR-17 | Insufficient-evidence state (FR-17) | coach component | e2e with an out-of-scope question | `frontend/e2e-mock-run.txt` — explanations.spec.ts: insufficient-evidence response | VERIFIED (mock E2E) |
| P3.5 | NFR-10 | Accessibility check on these panels (NFR-10) | e2e | axe-core clean | `frontend/e2e-mock-run.txt` — axe checks passed for explanation view; full panel coverage unproved | PARTIAL |
| P4.1 | FR-13 | Interactive board with objective line, hints, feedback, show-solution (give_up), theme tag, timer (FR-13) | `frontend/src/app/puzzles/` | e2e | No recorded test output proving this item. | UNVERIFIED |
| P4.2 | FR-13 | Progressive hint (theme, then from-square) recorded as hints_used (FR-13) | puzzle UI | e2e asserts hints_used above 0 in the attempt payload | `frontend/e2e-mock-run.txt` — puzzles.spec.ts: progressive hints and hints_used | VERIFIED (mock E2E) |
| P4.3 | NFR-10 | Text-input alternative (SAN or UCI) so the flow works by keyboard (NFR-10) | puzzle UI | keyboard-only e2e | `frontend/e2e-mock-run.txt` — puzzles.spec.ts: keyboard-only solve | VERIFIED (mock E2E) |
| P4.4 | FR-13 | No solution in any response before completion (FR-13) | mock server | e2e network interception | `frontend/e2e-mock-run.txt` — puzzles.spec.ts: no solution in pre-completion responses | VERIFIED (mock E2E) |
| P4.5 | FR-13 | Multi-move puzzle with engine reply (FR-13) | mock puzzles | e2e | `frontend/e2e-mock-run.txt` — multi-move puzzle test failed: rejected pin puzzle was not served | FAILED |
| P4.6 | FR-12 | Generate-puzzles button on the analysis page (FR-12) | analysis page | e2e | `frontend/e2e-mock-run.txt` — puzzles.spec.ts: generate-puzzles action | VERIFIED (mock E2E) |
| P5.1 | FR-14, FR-15, FR-16 | Learning view with counts, confidence, recommendation reason, history, accuracy by theme (FR-14, FR-15, FR-16) | `frontend/src/app/learning/` | e2e populated state | `frontend/e2e-mock-run.txt` — learning.spec.ts: populated profile and progress | VERIFIED (mock E2E) |
| P5.2 | FR-14 | Honest empty state and the skipped-games note (FR-14) | learning page | e2e empty state | `frontend/e2e-mock-run.txt` — test checked page sections, not a true empty profile | PARTIAL |
| P5.3 | FR-09, FR-10, FR-11 | Historical search box, filters, candidate chooser, import (FR-09, FR-10, FR-11) | dashboard | e2e unique and same-pair paths | `frontend/e2e-mock-run.txt` — historical.spec.ts: unique, ambiguous, and filter flows | VERIFIED (mock E2E) |
| P5.4 | FR-11 | Attribution badge, source metadata separate from engine analysis (FR-11) | game page | e2e | No recorded test output proving this item. | UNVERIFIED |
| P5.5 | FR-09 | SOURCE_UNAVAILABLE state pointing to upload (FR-09) | dashboard | e2e | `frontend/e2e-mock-run.txt` — test only asserts SOURCE_UNAVAILABLE is initially hidden; 503 path not triggered | PARTIAL |
| P5.6 | — | Mock dataset of five synthetic games with two between the same pair | `frontend/src/mocks/` | count games in the mock data | No recorded test output proving this item. | UNVERIFIED |
| P6.1 | FR-18, NFR-08 | FastAPI app with health endpoint, structured JSON logs with request IDs, contract error envelope (NFR-08, FR-18) | `backend/app` | `make up`, then `curl -s localhost:8000/api/v1/health` returns 200 | No recorded test output proving this item. | UNVERIFIED |
| P6.2 | — | Migration creating every SDD section 6 table | `backend/alembic` | `make migrate` on an empty database, then a test lists the tables | No recorded test output proving this item. | UNVERIFIED |
| P6.3 | — | Gap columns and tables: games.user_color, puzzles.owner_user_id, analysis_jobs.job_type and settings_json, historical_candidates | migration | the same test asserts them | No recorded test output proving this item. | UNVERIFIED |
| P6.4 | — | Docker Compose with postgres, api, worker, frontend | `infra/docker-compose.yml` | `docker compose config` valid; `docker compose up -d` healthy | No recorded test output proving this item. | UNVERIFIED |
| P6.5 | — | Stockfish pinned in the worker image with checksum | Dockerfile ARG | `docker compose run --rm worker sh -c "echo uci \| stockfish"` prints an id name line with the pinned version | No recorded test output proving this item. | UNVERIFIED |
| P6.6 | NFR-04 | `.env.example` and `.env.real`, no real secrets (NFR-04) | both files | open them; secrets scan from Step 5 | No recorded test output proving this item. | UNVERIFIED |
| P6.7 | — | Contract-test helper validating responses against the OpenAPI file | `backend/tests/contract` | `make test` runs a sample contract test | No recorded test output proving this item. | UNVERIFIED |
| P6.8 | — | CI runs backend lint and tests against a Postgres service | `.github/workflows/` | open the file | No recorded test output proving this item. | UNVERIFIED |
| P7.1 | FR-01 | Register, login, logout, me endpoints (FR-01) | `backend/app` auth routes | contract tests pass | No recorded test output proving this item. | UNVERIFIED |
| P7.2 | NFR-04 | argon2id password hashing (NFR-04) | auth service | test asserts hash prefix `$argon2id$` | No recorded test output proving this item. | UNVERIFIED |
| P7.3 | NFR-04 | JWT in an httpOnly SameSite=Lax cookie; Origin check on mutating requests; login rate limit (NFR-04) | auth service | tests for each | No recorded test output proving this item. | UNVERIFIED |
| P7.4 | NFR-05 | User-scoped repository base class; other users' objects return 404 (NFR-05) | repository layer | cross-user test | No recorded test output proving this item. | UNVERIFIED |
| P7.5 | NFR-05 | Delete-my-account and export endpoints (NFR-05) | users routes | tests | No recorded test output proving this item. | UNVERIFIED |
| P7.6 | NFR-05 | Deletion completeness test that covers every table with a user_id or owner_user_id (NFR-05) | backend tests | `make test`; read the test to confirm it introspects metadata | No recorded test output proving this item. | UNVERIFIED |
| P7.7 | FR-18 | audit_events for register, login, failed login, logout, deletion; no secrets in logs (FR-18) | audit code and test | log-capture test passes | No recorded test output proving this item. | UNVERIFIED |
| P7.8 | — | Flip: auth | `.env.real` | auth absent from the mock list; auth specs pass under `make e2e-mock` and `make e2e-real` | No recorded test output proving this item. | UNVERIFIED |
| P8.1 | FR-02 | Upload endpoint enforcing D6: size, extension and content sniffing, UTF-8, one game, standard chess, zero moves rejected (FR-02) | games routes | tests for each fixture: valid, illegal (message names ply 3), two games, non-UTF-8, oversized, Variant, zero-move; FEN/SetUp accepted | No recorded test output proving this item. | UNVERIFIED |
| P8.2 | FR-02 | python-chess parsing; parser errors reject; legality verified by replay; Seven Tag Roster normalized; partial dates handled (FR-02) | PGN service | tests | No recorded test output proving this item. | UNVERIFIED |
| P8.3 | NFR-02 | Original PGN stored byte-for-byte (NFR-02) | games table | byte-equality test | No recorded test output proving this item. | UNVERIFIED |
| P8.4 | FR-03 | Games list and detail with ply, san, uci, fen_before, fen_after (FR-03) | games routes | FEN at every ply equals an independent chess.Board replay | No recorded test output proving this item. | UNVERIFIED |
| P8.5 | — | user_color accepted on upload (D11) | upload route | test | No recorded test output proving this item. | UNVERIFIED |
| P8.6 | — | Flip: games | `.env.real` | games absent from the mock list; `games.spec.ts` passes unchanged in both modes | No recorded test output proving this item. | UNVERIFIED |
| P9.1 | FR-04 | UCI wrapper: Threads=1, Hash=64, depth limit, timeout, one restart then ENGINE_CRASH, exposes engine id name (FR-04) | `backend/app/services/engine` | engine-marked tests pass | No recorded test output proving this item. | UNVERIFIED |
| P9.2 | NFR-03 | Scores normalized to White's point of view; cp and mate_in kept separate (NFR-03) | analysis service | unit tests | No recorded test output proving this item. | UNVERIFIED |
| P9.3 | — | Win-probability function and mover-view helpers named `*_for_mover` | analysis service | unit tests | No recorded test output proving this item. | UNVERIFIED |
| P9.4 | NFR-01 | Each position analyzed once: N+1 engine calls for N plies (NFR-01) | analyze_game | counter test | No recorded test output proving this item. | UNVERIFIED |
| P9.5 | FR-05 | Classification with config-driven thresholds, missed_mate and allowed_mate, config snapshot stored (FR-05) | classify | table-driven tests: Black sign flip, mate-in-3 to mate-in-5 is not a blunder, boundaries | No recorded test output proving this item. | UNVERIFIED |
| P9.6 | NFR-03 | Terminal positions handled without calling the engine (NFR-03) | analyze_game | checkmate and stalemate tests | No recorded test output proving this item. | UNVERIFIED |
| P9.7 | FR-06 | Critical moments with deeper re-analysis and only-move check (FR-06) | detect_critical | tests | No recorded test output proving this item. | UNVERIFIED |
| P9.8 | NFR-03 | Known-answer engine tests: `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` gives a1a8 with mate in 1; `7k/5Q2/6K1/8/8/8/8/8 b - - 0 1` is stalemate; in `1. f3 e5 2. g4 Qh4#`, 2. g4 is a blunder with allowed_mate (NFR-03) | engine tests | `pytest -m engine -rs` shows them passing, not skipped | No recorded test output proving this item. | UNVERIFIED |
| P9.9 | — | Golden file at depth 12 with a version-mismatch guard | `scripts/make_golden.py`, golden JSON | golden test passes | No recorded test output proving this item. | UNVERIFIED |
| P9.10 | NFR-03 | Every PV replays legally (NFR-03) | property test | test passes | No recorded test output proving this item. | UNVERIFIED |
| P9.11 | — | CLI prints a table for a game | `python -m app.services.analysis.cli` | run it on a fixture PGN | No recorded test output proving this item. | UNVERIFIED |
| P10.1 | NFR-07 | Database-backed queue with FOR UPDATE SKIP LOCKED and a worker heartbeat (NFR-07, D2) | queue code | `rg -n "SKIP LOCKED" backend` | No recorded test output proving this item. | UNVERIFIED |
| P10.2 | NFR-02 | States, progress per position, stale-job requeue, bounded retry; invalid PGN never retried (NFR-02) | worker | integration tests | No recorded test output proving this item. | UNVERIFIED |
| P10.3 | FR-04, FR-08 | Analysis endpoints: start (202), job status, retry, cancel, results (FR-04, FR-08) | analysis routes | contract tests | No recorded test output proving this item. | UNVERIFIED |
| P10.4 | NFR-02 | A re-run replaces position_analyses in one transaction and never touches pgn_text (NFR-02) | repository | test compares pgn_text hash before and after | No recorded test output proving this item. | UNVERIFIED |
| P10.5 | NFR-02 | Crash test: worker killed mid-job, job requeued and completed (NFR-02) | integration test | passes | No recorded test output proving this item. | UNVERIFIED |
| P10.6 | NFR-07 | Two workers never take the same job (NFR-07) | integration test | passes | No recorded test output proving this item. | UNVERIFIED |
| P10.7 | FR-18 | Job lifecycle and engine errors logged to audit_events and logs without secrets; health shows heartbeat age (FR-18) | audit code | tests | No recorded test output proving this item. | UNVERIFIED |
| P10.8 | — | End-to-end engine test: the Qxf7# fixture completes with 8 position rows | engine-marked test | passes | No recorded test output proving this item. | UNVERIFIED |
| P10.9 | NFR-01 | Benchmark script with seeded fallback game and a warning when not representative (NFR-01) | `scripts/bench_analysis.py` | run it; record wall time and time per position | No recorded test output proving this item. | UNVERIFIED |
| P10.10 | — | Flip: analysis | `.env.real` | analysis absent from the mock list; `analysis.spec.ts` passes unchanged in both modes with real Stockfish | No recorded test output proving this item. | UNVERIFIED |
| P11.1 | NFR-04 | Provider interface, FakeLLMProvider, one real provider chosen by LLM_PROVIDER; timeouts and backoff; keys server-side only (NFR-04) | `backend/app/services/llm` | tests; secrets scan | No recorded test output proving this item. | UNVERIFIED |
| P11.2 | NFR-09 | Context packet per SDD section 8 with precomputed SAN and formatted evaluation strings; free-text PGN headers excluded (NFR-09) | packet builder | injection test asserts the Event header never reaches the provider | No recorded test output proving this item. | UNVERIFIED |
| P11.3 | FR-07 | Output schema with separate engine_facts and coaching fields (FR-07) | schema | tests | No recorded test output proving this item. | UNVERIFIED |
| P11.4 | NFR-03 | Validator with four checks: allowed and legal moves, numbers equal packet strings, piece-on-square claims match the FEN, no unsupported forced or mate claims (NFR-03) | validator | adversarial tests (a) to (d) rejected, a valid output accepted | No recorded test output proving this item. | UNVERIFIED |
| P11.5 | NFR-09 | One regeneration with errors fed back, then deterministic fallback; validation_status, model_name, prompt_version stored (NFR-09) | explanation service | tests | No recorded test output proving this item. | UNVERIFIED |
| P11.6 | NFR-02 | Explanations run as their own job type; LLM timeout leaves analysis returning 200 (NFR-02) | job code and test | passes | No recorded test output proving this item. | UNVERIFIED |
| P11.7 | FR-07 | Explanation list and retry endpoints (FR-07) | routes | contract tests | No recorded test output proving this item. | UNVERIFIED |
| P11.8 | FR-17 | Coach endpoint with deterministic context selection, validator reuse, insufficient_evidence, question treated as data (FR-17) | coach routes | tests: rating question, injection question, invented move rejected | No recorded test output proving this item. | UNVERIFIED |
| P11.9 | — | Flip: explanations and coach | `.env.real` | both absent from the mock list; Prompt 3 specs pass unchanged in both modes | No recorded test output proving this item. | UNVERIFIED |
| P12.1 | FR-12, NFR-05 | Candidate extraction from mistakes, blunders and missed mates, owned by the game's owner (FR-12, NFR-05) | puzzle service | tests | No recorded test output proving this item. | UNVERIFIED |
| P12.2 | FR-12 | Verification job per D9 with verified or rejected status and reason codes (ambiguous, not_winning, unstable, illegal_solution) (FR-12) | puzzle_verify job | tests | No recorded test output proving this item. | UNVERIFIED |
| P12.3 | FR-12 | Known-answer cases: `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` verified with a1a8; `6k1/5ppp/8/8/8/8/1Q3PPP/R5K1 w - - 0 1` rejected as ambiguous; a drawn position rejected as not_winning (FR-12) | tests | `pytest -m engine -rs` | No recorded test output proving this item. | UNVERIFIED |
| P12.4 | FR-12 | Theme detectors and difficulty as pure, tested functions (FR-12) | detectors | one known-answer FEN per detector | No recorded test output proving this item. | UNVERIFIED |
| P12.5 | FR-13 | Next, hint, attempts, generate endpoints (FR-13) | routes | contract tests | No recorded test output proving this item. | UNVERIFIED |
| P12.6 | FR-13, NFR-05 | Next-puzzle response never contains solution data; unverified puzzles never served; other users' puzzles return 404 (FR-13, NFR-05) | tests | tests assert on the full response text | No recorded test output proving this item. | UNVERIFIED |
| P12.7 | — | Flip: puzzles | `.env.real` | puzzles absent from the mock list; Prompt 4 specs pass unchanged in both modes | No recorded test output proving this item. | UNVERIFIED |
| P13.1 | FR-14 | Evidence from the user's own side only; games without user_color excluded and counted (FR-14) | learning service | test that opponent mistakes are not counted | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P13.2 | FR-14, FR-15 | Recency weighting and confidence n/(n+5); minimum 3 observations (FR-14, FR-15) | learning service | fixed-clock tests | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P13.3 | FR-15 | Recommender with reason citing counts and visible verified puzzles (FR-15) | recommender | tests | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P13.4 | FR-14, FR-16 | Profile and progress endpoints (FR-14, FR-16) | routes | contract tests | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P13.5 | — | Flip: learning | `.env.real` | learning absent from the mock list; Prompt 5 learning specs pass unchanged in both modes | No recorded test output proving this item. | UNVERIFIED |
| P14.1 | FR-09 | SourceAdapter interface and LocalDatasetAdapter indexing HISTORICAL_PGN_DIR (FR-09) | `backend/app/services/historical` | tests | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P14.2 | FR-11 | Disabled OnlineAdapter skeleton and a `docs/SOURCES.md` template; no online source enabled (FR-11) | adapter and doc | `rg -n -i "enabled" docs/SOURCES.md` and config check | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P14.3 | FR-09, FR-10 | Resolver: name normalization, fuzzy matching, uniqueness rule, filters (FR-09, FR-10) | resolver | tests: unique, same-pair ambiguous, `Last, First` and `First Last`, no match | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P14.4 | FR-11 | Search and import endpoints; import uses the same PGN validator, stores source metadata, starts analysis (FR-11) | routes | contract tests | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P14.5 | FR-09 | SOURCE_UNAVAILABLE with upload still working (FR-09) | routes | test | No corresponding backend route/service file in `backend/app` at preparation. | MISSING |
| P14.6 | — | Flip: historical | `.env.real` | historical absent from the mock list; Prompt 5 historical specs pass unchanged in both modes | No recorded test output proving this item. | UNVERIFIED |
| P15.1 | — | MSW and the MOCK DATA banner absent from production builds; mock mode still works for development | frontend build config | build and inspect the bundle; `make e2e-mock` | No recorded test output proving this item. | UNVERIFIED |
| P15.2 | NFR-06 | Contract coverage test: every operationId has a contract test (NFR-06) | backend tests | `make test` | No recorded test output proving this item. | UNVERIFIED |
| P15.3 | NFR-05 | Route-matrix test: every ID-taking route called with another user's IDs returns 404 or 401, never 200 (NFR-05) | backend tests | `make test` | No recorded test output proving this item. | UNVERIFIED |
| P15.4 | NFR-04 | Upload-limit tests, strict CORS, rate limits (NFR-04) | backend | tests | No recorded test output proving this item. | UNVERIFIED |
| P15.5 | NFR-04 | pip-audit, npm audit and a secret scan in CI (NFR-04) | `.github/workflows/` | open the file | No recorded test output proving this item. | UNVERIFIED |
| P15.6 | NFR-01 | `docs/PERF.md` with machine specs, wall time, time per position, peak memory and the NFR-01 verdict (NFR-01) | `docs/PERF.md` | file has real numbers; re-run the benchmark and compare | No recorded test output proving this item. | UNVERIFIED |
| P15.7 | NFR-08 | Backup script and tested restore; migrations upgrade and downgrade on an empty database (NFR-08) | `scripts/backup.sh`, tests | run the restore test | No recorded test output proving this item. | UNVERIFIED |
| P15.8 | NFR-08 | Clean-machine script following the README (NFR-08) | script and README | run it | No recorded test output proving this item. | UNVERIFIED |
| P15.9 | — | Seed script and `docs/DEMO.md` per Implementation Plan section 12 | files | run the seed script | No recorded test output proving this item. | UNVERIFIED |
| P15.10 | NFR-09 | `docs/TRACEABILITY.md` mapping every FR and NFR to code and test, with an honest GAP list (NFR-09) | file | spot-check 5 rows against the code | No recorded test output proving this item. | UNVERIFIED |
| P15.11 | FR-18 | `docs/RELEASE_CHECKLIST.md` with evidence or HUMAN for each item (FR-18) | file | read it | No recorded test output proving this item. | UNVERIFIED |
| P15.12 | — | `make test`, `make e2e-mock` and `make e2e-real` all green | repository | run all three | `frontend/e2e-mock-run.txt` — 31 passed, 1 failed; backend and real-mode suites not recorded | FAILED |

## Gaps

- Missing backend scope: P13.1–P13.4 (learning evidence/recommendations/routes) and P14.1–P14.5 (historical adapters/resolver/routes).
- Failed recorded check: P4.5. The mock multi-move test expects a rejected `pin` puzzle; the saved output shows that test failing.
- Failed release gate: P15.12. The saved mock E2E run is 31/32; backend and real-mode suites have no recorded output here.
- Partial checks are not completion claims. Their uncovered parts are stated inline in the matrix.
- All rows marked `UNVERIFIED` remain gaps until a matching test/check output is recorded. P15.6 has no completed representative benchmark; see `docs/PERF.md`.
- `VERIFIED (mock E2E)` does not prove real-backend behavior or a domain flip.

Item count parsed from source: **125** (expected 125).
