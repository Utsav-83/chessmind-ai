# ChessMind AI: Project Synopsis and Completion Audit

Place this file at `docs/PROJECT_STATUS.md` in the repository.

**Purpose.** Part 1 tells any agent what ChessMind AI is and how it is meant to be built. Part 2 tells the agent how to inspect the files on this machine, run the checks, and work out how much is finished. Part 3 is the checklist it works through. Part 4 is the report it writes.

**Paste this to the agent that does the audit:**

```text
Read docs/PROJECT_STATUS.md completely. Then audit this repository by following Part 2 exactly, using the checklist in Part 3. Do not modify any file except docs/STATUS_REPORT.md, which you create from the template in Part 4. Do not trust any earlier status report, README claim or commit message: every status must come from evidence you found and a check you ran in this session. When finished, print the headline numbers and the continuation prompt.
```

---

# Part 1: Synopsis

## 1.1 What the project is

ChessMind AI is an adaptive chess coach. A registered player uploads a game (PGN), the system replays it, has Stockfish analyze every position, labels each move, finds the critical moments, and explains them in plain language. The explanations come from an LLM, but only from facts the engine produced, and a validator rejects any move, number or piece claim the engine did not supply. From the analysis the system builds engine-verified puzzles out of the player's own mistakes, tracks which themes the player keeps getting wrong, and recommends practice. A player can also ask for a historical game by player names, and ask a game-aware coach questions about the game on screen.

Source documents (the first three are authoritative; the combined engineering document repeats them):

- `docs/SRS.md`: what must be built, with priorities (Must, Should)
- `docs/SDD.md`: design, data model (section 6), API (section 7), LLM packet (section 8), repository layout (section 11)
- `docs/IMPLEMENTATION_PLAN.md`: phases, sprints, release checklist (section 10), demonstration (section 12)
- `docs/DECISIONS.md`: the project's resolved decisions D1 to D13, which win wherever the documents are silent or conflict
- `docs/openapi.yaml`: the API contract that frontend and backend must both obey

## 1.2 How it is being built

The project is built **frontend first**. Prompts 0 to 5 build the whole interface against mock data (MSW). Prompts 6 to 14 build the real backend one domain at a time. When a backend prompt finishes a domain, that domain is removed from `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real` and the same Playwright specs must pass in both mock and real mode. Prompt 15 hardens and releases.

So at any moment the repository can legitimately be in a mixed state: some domains real, others still mocked. The audit must report which.

## 1.3 Architecture in one paragraph

Next.js (TypeScript, Tailwind) frontend calling one typed client generated from `docs/openapi.yaml`. FastAPI backend with SQLAlchemy and Alembic on PostgreSQL. A separate worker process runs a database-backed job queue and drives Stockfish over UCI through python-chess. python-chess decides legality; Stockfish decides evaluation, best move and principal variation; the LLM only phrases what the engine produced. Everything runs under Docker Compose.

## 1.4 Requirements and where they are built

Priority is from the SRS. A requirement counts as satisfied only when every checklist item tagged with it is DONE.

| Req | Title | Priority | Built in prompts |
|---|---|---|---|
| FR-01 | Authentication | Must | 1, 7 |
| FR-02 | PGN upload | Must | 1, 8 |
| FR-03 | Game replay | Must | 1, 8 |
| FR-04 | Engine analysis | Must | 2, 9, 10 |
| FR-05 | Move classification | Must | 9 |
| FR-06 | Critical moments | Must | 2, 9 |
| FR-07 | AI explanations | Must | 3, 11 |
| FR-08 | Analysis report | Must | 2, 10 |
| FR-09 | Historical search | Should | 5, 14 |
| FR-10 | Ambiguity resolution | Should | 5, 14 |
| FR-11 | Historical PGN import | Should | 5, 14 |
| FR-12 | Puzzle extraction | Must | 12 |
| FR-13 | Puzzle interaction | Must | 4, 12 |
| FR-14 | Player profile | Should | 5, 13 |
| FR-15 | Recommendations | Should | 5, 13 |
| FR-16 | Progress tracking | Should | 5, 13 |
| FR-17 | Game-aware coach | Should | 3, 11 |
| FR-18 | Audit and operations | Must | 7, 10, 15 |
| NFR-01 | Performance (40-move game report within 60 s) | n/a | 10, 15 |
| NFR-02 | Reliability (failures never corrupt the PGN; safe retry) | n/a | 10, 11 |
| NFR-03 | Correctness (moves legal; evaluations from the engine) | n/a | 9, 11 |
| NFR-04 | Security | n/a | 7, 15 |
| NFR-05 | Privacy and deletion | n/a | 7, 12, 15 |
| NFR-06 | Maintainability (module separation) | n/a | 6 to 14 |
| NFR-07 | Background workers for long jobs | n/a | 10 |
| NFR-08 | Portability (Docker, local setup) | n/a | 6, 15 |
| NFR-09 | Explainability (trace to position, engine result, model, prompt version) | n/a | 2, 11 |
| NFR-10 | Accessibility (screen sizes, keyboard) | n/a | 1 to 5, 15 |

## 1.5 Key decisions an auditor needs to know

These are in `docs/DECISIONS.md`; the audit checks the code follows them. Evaluations are stored from White's point of view. Moves are labelled from the mover's win-probability loss (best, good, inaccuracy, mistake, blunder). Each position is analyzed once, so a game of N plies costs N+1 engine calls. Tests use a pinned Stockfish at fixed depth with one thread. Puzzles are accepted only if the best first move is winning and unique. The learning profile counts only the user's own side. Other users' objects return 404.

---

# Part 2: Audit protocol

Follow these steps in order.

## Step 0: Rules of conduct

- Read-only. The only file you may create or change is `docs/STATUS_REPORT.md`.
- You may run builds, linters, tests, `docker compose up`, and the benchmark. You must not run `git clean`, `git reset`, `git checkout` on tracked files, `docker compose down -v`, `rm -rf`, or anything that deletes data. Do not commit.
- Never write a status you did not verify in this session. Quote the command and the decisive line of its output for every item.

## Step 1: Inventory

1. `git rev-parse HEAD`, `git status --short`, and `git log --oneline -20`. If there is no git repository or no `frontend/` or `backend/` directory, report 0% and stop after Step 7.
2. List the tree to depth 3 (ignore node_modules, .venv, .next, caches).
3. Compare the layout with SDD section 11. Where it differs, locate things by content with `rg` and record the deviation.

## Step 2: Toolchain

Record versions of: node, npm or pnpm, python, docker and docker compose, make, and Stockfish (`echo uci | stockfish`). Any check that needs a missing tool gets **UNVERIFIED**, never DONE.

## Step 3: Mode detection

Read `.env.example` and `.env.real` and find `NEXT_PUBLIC_MOCK_DOMAINS`. Report, for each of the eight domains (auth, games, analysis, explanations, coach, puzzles, learning, historical), whether it is **mocked** or **real**. A domain with no backend code is mocked by definition; a domain listed as real without backend code is a defect.

## Step 4: Walk the checklist

For each item in Part 3, in order:

1. Find the evidence named in the **Evidence** column.
2. Run the **Verify** column.
3. Assign exactly one status:
   - **DONE**: evidence exists and the check passed in this session.
   - **PARTIAL**: evidence exists but the check fails, or covers only part of the item.
   - **MISSING**: no evidence.
   - **BROKEN**: it exists but crashes, fails lint, or does not build.
   - **UNVERIFIED**: the check could not run (missing tool, no database, no engine).
   - **HUMAN**: needs a person (see Part 3, section H). Do not guess.

Items for prompts 7 to 14 that say "flip" are DONE only if the domain is absent from `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real` **and** both `make e2e-mock` and `make e2e-real` pass for that domain's specs.

## Step 5: Look for fakery

Search the whole repository and record findings. Any feature whose only test is skipped or empty is PARTIAL at best.

- Stubs and placeholders: `rg -n -e NotImplementedError -e "TODO" -e "FIXME" -e "pass  # " backend frontend/src`
- Skipped or weak tests: `rg -n -e "pytest.mark.skip" -e xfail -e "test.skip" -e "it.skip" -e "describe.skip" backend frontend`, and run `pytest -rs` to list skips. Engine tests must not be skipped.
- Chess facts hardcoded outside tests and mocks: look for hardcoded best moves or evaluations in `backend/app`.
- Mock code reachable in production paths: `rg -n -i "msw" frontend/src` outside `mocks/` and test setup.
- Direct network calls from the frontend outside `frontend/src/api/client.ts`.
- Secrets: `rg -n -i -e "api[_-]?key\s*=" -e "password\s*=" -e "secret" -g "!*.lock" .` and inspect hits.

## Step 6: Score

- **Strict %** = DONE items divided by (total items minus HUMAN items).
- **Lenient %** = (DONE + 0.5 times PARTIAL) divided by the same denominator.
- Compute both per prompt and overall.
- **Requirement status**: for each FR and NFR in section 1.4, DONE if every item tagged with it is DONE; PARTIAL if some are; MISSING if none are.
- **MVP gate**: the MVP is complete only if every Must requirement (FR-01 to FR-08, FR-12, FR-13, FR-18) is DONE and all domains are real. State this as YES or NO and list what blocks it.

## Step 7: Write the report

Create `docs/STATUS_REPORT.md` using the template in Part 4. Finish with the **continuation prompt**: the lowest-numbered prompt that has any item not DONE (ignoring HUMAN), followed by the exact list of unfinished items, so the next agent can complete only what is missing.

---

# Part 3: Checklist

Verify commands assume the Makefile targets the prompts created (`make lint`, `make test`, `make e2e-mock`, `make e2e-real`, `make migrate`, `make up`, `make dev-real`). If a target is missing, that is itself a finding; fall back to the underlying tool and say so.

## Prompt 0: Frontend bootstrap, contract and mock layer

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P0.1 | AGENTS.md with the 12 rules including the flip procedure | `AGENTS.md` | `rg -c "Flip procedure" AGENTS.md` returns 1 |
| P0.2 | Decisions D1 to D13 | `docs/DECISIONS.md` | `rg -c "^D[0-9]+ " docs/DECISIONS.md` is at least 13 |
| P0.3 | OpenAPI contract exists and lints | `docs/openapi.yaml` | `make lint` passes its OpenAPI lint step |
| P0.4 | Contract contains every operation in Appendix A | `docs/openapi.yaml` | run the Appendix B script; it prints no MISSING lines |
| P0.5 | Typed schema generated from the contract | `frontend/src/api/schema.ts` | regenerate with the repo's script, then `git diff --exit-code frontend/src/api/schema.ts` |
| P0.6 | One typed client is the only caller of fetch | `frontend/src/api/client.ts` | `rg "fetch\(" frontend/src -g "!**/api/client.ts" -g "!**/*.test.*"` prints nothing |
| P0.7 | MSW mocks for all eight domains, switched by `NEXT_PUBLIC_MOCK_DOMAINS` | `frontend/src/mocks/` | handlers exist per domain; `rg NEXT_PUBLIC_MOCK_DOMAINS frontend` |
| P0.8 | MOCK DATA banner while any domain is mocked | frontend layout | smoke e2e asserts the banner text; `make e2e-mock` |
| P0.9 | Mock-validity test (every mock response validates against the contract) | frontend tests | `make test` includes it and passes |
| P0.10 | Shell with navigation (Dashboard, Games, Puzzles, Learning), 404, shared loading and error components | `frontend/src/app` | smoke e2e clicks every nav item |
| P0.11 | CI workflow: lint, typecheck, vitest, build, schema-diff check | `.github/workflows/` | open the file; each step present |

## Prompt 1: Auth screens, dashboard, upload and replay (mock)

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P1.1 | Register, login, logout screens and a logged-out redirect (FR-01) | auth pages and layout guard | auth e2e passes in mock mode |
| P1.2 | Dashboard with recent games and an upload control including the user_color choice (FR-02) | dashboard page | e2e uploads a PGN with each choice |
| P1.3 | Mock games domain enforces the PGN rules in D6 with the final error codes (FR-02) | `frontend/src/mocks/` games handler | unit tests cover: multi-game gives MULTIPLE_GAMES; oversize; non-UTF-8; illegal move names the ply; Variant header; zero moves; FEN/SetUp accepted |
| P1.4 | Original PGN text kept byte-for-byte in the mock (FR-02) | mock store | a unit test compares input and stored text |
| P1.5 | Game page with board, clickable move list, FEN taken from the API (FR-03) | `frontend/src/app/games/` | e2e steps through 4. Qxf7# game and asserts the FEN at ply 7 |
| P1.6 | Keyboard navigation, responsive layout, loading and error states (NFR-10) | game page | e2e keyboard test; axe-core reports no critical or serious violations |
| P1.7 | `games.spec.ts` carries no mock-only assumptions | `frontend/e2e/games.spec.ts` | `make e2e-mock` passes; read the file for mock-specific steps |

## Prompt 2: Analysis report UI (mock)

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P2.1 | Start analysis, progress, failure, retry, cancel (FR-04) | analysis UI and mock job | e2e covers progress, failure then retry |
| P2.2 | Evaluation graph with click-to-jump (FR-08) | graph component | e2e clicks the blunder point and asserts the board ply |
| P2.3 | Label badges that use text or icon as well as colour (FR-05, NFR-10) | move list component | e2e or unit test asserts non-colour indicator |
| P2.4 | Critical-moments list that jumps the board (FR-06) | report page | e2e |
| P2.5 | Best-move arrow and PV in SAN (FR-04) | board component | e2e or component test |
| P2.6 | Summary card and engine footer with name, version, depth, config snapshot (FR-08, NFR-09) | report page | e2e asserts footer fields |
| P2.7 | Hand-written realistic mock results for the two fixture games, including 1. f3 e5 2. g4 Qh4# with 2. g4 a blunder | mock analysis data | `rg -n "Qh4" frontend/src/mocks`; e2e |
| P2.8 | `analysis.spec.ts` passes; the failure-then-retry case is mock-driven (`[Analysis-Fail]` PGN header, ignored by a real backend) until a real-backend failure path exists, the other cases are mode-agnostic | `frontend/e2e/analysis.spec.ts` | `make e2e-mock` |

## Prompt 3: Explanation panel and coach UI (mock)

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P3.1 | Explanation panel separating engine facts from coaching, with evidence beside it (FR-07, NFR-09) | explanation component | e2e |
| P3.2 | All four validation statuses render (valid, regenerated, fallback, failed); fallback marked as template; Retry on failed (FR-07) | explanation component and mock | e2e covers each status and Retry |
| P3.3 | Coach chat panel with referenced moves that jump the board (FR-17) | coach component | e2e |
| P3.4 | Insufficient-evidence state (FR-17) | coach component | e2e with an out-of-scope question |
| P3.5 | Accessibility check on these panels (NFR-10) | e2e | axe-core clean |

## Prompt 4: Puzzle UI (mock)

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P4.1 | Interactive board with objective line, hints, feedback, show-solution (give_up), theme tag, timer (FR-13) | `frontend/src/app/puzzles/` | e2e |
| P4.2 | Progressive hint (theme, then from-square) recorded as hints_used (FR-13) | puzzle UI | e2e asserts hints_used above 0 in the attempt payload |
| P4.3 | Text-input alternative (SAN or UCI) so the flow works by keyboard (NFR-10) | puzzle UI | keyboard-only e2e |
| P4.4 | No solution in any response before completion (FR-13) | mock server | e2e network interception |
| P4.5 | Multi-move puzzle with engine reply (FR-13) | mock puzzles | e2e |
| P4.6 | Generate-puzzles button on the analysis page (FR-12) | analysis page | e2e |

## Prompt 5: Learning view and historical search UI (mock)

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P5.1 | Learning view with counts, confidence, recommendation reason, history, accuracy by theme (FR-14, FR-15, FR-16) | `frontend/src/app/learning/` | e2e populated state |
| P5.2 | Honest empty state and the skipped-games note (FR-14) | learning page | e2e empty state |
| P5.3 | Historical search box, filters, candidate chooser, import (FR-09, FR-10, FR-11) | dashboard | e2e unique and same-pair paths |
| P5.4 | Attribution badge, source metadata separate from engine analysis (FR-11) | game page | e2e |
| P5.5 | SOURCE_UNAVAILABLE state pointing to upload (FR-09) | dashboard | e2e |
| P5.6 | Mock dataset of five synthetic games with two between the same pair | `frontend/src/mocks/` | count games in the mock data |

## Prompt 6: Backend foundation

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P6.1 | FastAPI app with health endpoint, structured JSON logs with request IDs, contract error envelope (NFR-08, FR-18) | `backend/app` | `make up`, then `curl -s localhost:8000/api/v1/health` returns 200 |
| P6.2 | Migration creating every SDD section 6 table | `backend/alembic` | `make migrate` on an empty database, then a test lists the tables |
| P6.3 | Gap columns and tables: games.user_color, puzzles.owner_user_id, analysis_jobs.job_type and settings_json, historical_candidates | migration | the same test asserts them |
| P6.4 | Docker Compose with postgres, api, worker, frontend | `infra/docker-compose.yml` | `docker compose config` valid; `docker compose up -d` healthy |
| P6.5 | Stockfish pinned in the worker image with checksum | Dockerfile ARG | `docker compose run --rm worker sh -c "echo uci | stockfish"` prints an id name line with the pinned version |
| P6.6 | `.env.example` and `.env.real`, no real secrets (NFR-04) | both files | open them; secrets scan from Step 5 |
| P6.7 | Contract-test helper validating responses against the OpenAPI file | `backend/tests/contract` | `make test` runs a sample contract test |
| P6.8 | CI runs backend lint and tests against a Postgres service | `.github/workflows/` | open the file |

## Prompt 7: Auth backend. Flip: auth

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P7.1 | Register, login, logout, me endpoints (FR-01) | `backend/app` auth routes | contract tests pass |
| P7.2 | argon2id password hashing (NFR-04) | auth service | test asserts hash prefix `$argon2id$` |
| P7.3 | JWT in an httpOnly SameSite=Lax cookie; Origin check on mutating requests; login rate limit (NFR-04) | auth service | tests for each |
| P7.4 | User-scoped repository base class; other users' objects return 404 (NFR-05) | repository layer | cross-user test |
| P7.5 | Delete-my-account and export endpoints (NFR-05) | users routes | tests |
| P7.6 | Deletion completeness test that covers every table with a user_id or owner_user_id (NFR-05) | backend tests | `make test`; read the test to confirm it introspects metadata |
| P7.7 | audit_events for register, login, failed login, logout, deletion; no secrets in logs (FR-18) | audit code and test | log-capture test passes |
| P7.8 | Flip: auth | `.env.real` | auth absent from the mock list; auth specs pass under `make e2e-mock` and `make e2e-real` |

## Prompt 8: PGN API. Flip: games

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P8.1 | Upload endpoint enforcing D6: size, extension and content sniffing, UTF-8, one game, standard chess, zero moves rejected (FR-02) | games routes | tests for each fixture: valid, illegal (message names ply 3), two games, non-UTF-8, oversized, Variant, zero-move; FEN/SetUp accepted |
| P8.2 | python-chess parsing; parser errors reject; legality verified by replay; Seven Tag Roster normalized; partial dates handled (FR-02) | PGN service | tests |
| P8.3 | Original PGN stored byte-for-byte (NFR-02) | games table | byte-equality test |
| P8.4 | Games list and detail with ply, san, uci, fen_before, fen_after (FR-03) | games routes | FEN at every ply equals an independent chess.Board replay |
| P8.5 | user_color accepted on upload (D11) | upload route | test |
| P8.6 | Flip: games | `.env.real` | games absent from the mock list; `games.spec.ts` passes unchanged in both modes |

## Prompt 9: Engine layer and analysis math

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P9.1 | UCI wrapper: Threads=1, Hash=64, depth limit, timeout, one restart then ENGINE_CRASH, exposes engine id name (FR-04) | `backend/app/services/engine` | engine-marked tests pass |
| P9.2 | Scores normalized to White's point of view; cp and mate_in kept separate (NFR-03) | analysis service | unit tests |
| P9.3 | Win-probability function and mover-view helpers named `*_for_mover` | analysis service | unit tests |
| P9.4 | Each position analyzed once: N+1 engine calls for N plies (NFR-01) | analyze_game | counter test |
| P9.5 | Classification with config-driven thresholds, missed_mate and allowed_mate, config snapshot stored (FR-05) | classify | table-driven tests: Black sign flip, mate-in-3 to mate-in-5 is not a blunder, boundaries |
| P9.6 | Terminal positions handled without calling the engine (NFR-03) | analyze_game | checkmate and stalemate tests |
| P9.7 | Critical moments with deeper re-analysis and only-move check (FR-06) | detect_critical | tests |
| P9.8 | Known-answer engine tests: `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` gives a1a8 with mate in 1; `7k/5Q2/6K1/8/8/8/8/8 b - - 0 1` is stalemate; in `1. f3 e5 2. g4 Qh4#`, 2. g4 is a blunder with allowed_mate (NFR-03) | engine tests | `pytest -m engine -rs` shows them passing, not skipped |
| P9.9 | Golden file at depth 12 with a version-mismatch guard | `scripts/make_golden.py`, golden JSON | golden test passes |
| P9.10 | Every PV replays legally (NFR-03) | property test | test passes |
| P9.11 | CLI prints a table for a game | `python -m app.services.analysis.cli` | run it on a fixture PGN |

## Prompt 10: Job system and analysis API. Flip: analysis

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P10.1 | Database-backed queue with FOR UPDATE SKIP LOCKED and a worker heartbeat (NFR-07, D2) | queue code | `rg -n "SKIP LOCKED" backend` |
| P10.2 | States, progress per position, stale-job requeue, bounded retry; invalid PGN never retried (NFR-02) | worker | integration tests |
| P10.3 | Analysis endpoints: start (202), job status, retry, cancel, results (FR-04, FR-08) | analysis routes | contract tests |
| P10.4 | A re-run replaces position_analyses in one transaction and never touches pgn_text (NFR-02) | repository | test compares pgn_text hash before and after |
| P10.5 | Crash test: worker killed mid-job, job requeued and completed (NFR-02) | integration test | passes |
| P10.6 | Two workers never take the same job (NFR-07) | integration test | passes |
| P10.7 | Job lifecycle and engine errors logged to audit_events and logs without secrets; health shows heartbeat age (FR-18) | audit code | tests |
| P10.8 | End-to-end engine test: the Qxf7# fixture completes with 8 position rows | engine-marked test | passes |
| P10.9 | Benchmark script with seeded fallback game and a warning when not representative (NFR-01) | `scripts/bench_analysis.py` | run it; record wall time and time per position |
| P10.10 | Flip: analysis | `.env.real` | analysis absent from the mock list; `analysis.spec.ts` passes unchanged in both modes with real Stockfish |

## Prompt 11: LLM gateway, explanations and coach. Flip: explanations, coach

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P11.1 | Provider interface, FakeLLMProvider, one real provider chosen by LLM_PROVIDER; timeouts and backoff; keys server-side only (NFR-04) | `backend/app/services/llm` | tests; secrets scan |
| P11.2 | Context packet per SDD section 8 with precomputed SAN and formatted evaluation strings; free-text PGN headers excluded (NFR-09) | packet builder | injection test asserts the Event header never reaches the provider |
| P11.3 | Output schema with separate engine_facts and coaching fields (FR-07) | schema | tests |
| P11.4 | Validator with four checks: allowed and legal moves, numbers equal packet strings, piece-on-square claims match the FEN, no unsupported forced or mate claims (NFR-03) | validator | adversarial tests (a) to (d) rejected, a valid output accepted |
| P11.5 | One regeneration with errors fed back, then deterministic fallback; validation_status, model_name, prompt_version stored (NFR-09) | explanation service | tests |
| P11.6 | Explanations run as their own job type; LLM timeout leaves analysis returning 200 (NFR-02) | job code and test | passes |
| P11.7 | Explanation list and retry endpoints (FR-07) | routes | contract tests |
| P11.8 | Coach endpoint with deterministic context selection, validator reuse, insufficient_evidence, question treated as data (FR-17) | coach routes | tests: rating question, injection question, invented move rejected |
| P11.9 | Flip: explanations and coach | `.env.real` | both absent from the mock list; Prompt 3 specs pass unchanged in both modes |

## Prompt 12: Puzzles backend. Flip: puzzles

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P12.1 | Candidate extraction from mistakes, blunders and missed mates, owned by the game's owner (FR-12, NFR-05) | puzzle service | tests |
| P12.2 | Verification job per D9 with verified or rejected status and reason codes (ambiguous, not_winning, unstable, illegal_solution) (FR-12) | puzzle_verify job | tests |
| P12.3 | Known-answer cases: `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` verified with a1a8; `6k1/5ppp/8/8/8/8/1Q3PPP/R5K1 w - - 0 1` rejected as ambiguous; a drawn position rejected as not_winning (FR-12) | tests | `pytest -m engine -rs` |
| P12.4 | Theme detectors and difficulty as pure, tested functions (FR-12) | detectors | one known-answer FEN per detector |
| P12.5 | Next, hint, attempts, generate endpoints (FR-13) | routes | contract tests |
| P12.6 | Next-puzzle response never contains solution data; unverified puzzles never served; other users' puzzles return 404 (FR-13, NFR-05) | tests | tests assert on the full response text |
| P12.7 | Flip: puzzles | `.env.real` | puzzles absent from the mock list; Prompt 4 specs pass unchanged in both modes |

## Prompt 13: Player model and recommendations. Flip: learning

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P13.1 | Evidence from the user's own side only; games without user_color excluded and counted (FR-14) | learning service | test that opponent mistakes are not counted |
| P13.2 | Recency weighting and confidence n/(n+5); minimum 3 observations (FR-14, FR-15) | learning service | fixed-clock tests |
| P13.3 | Recommender with reason citing counts and visible verified puzzles (FR-15) | recommender | tests |
| P13.4 | Profile and progress endpoints (FR-14, FR-16) | routes | contract tests |
| P13.5 | Flip: learning | `.env.real` | learning absent from the mock list; Prompt 5 learning specs pass unchanged in both modes |

## Prompt 14: Historical retrieval. Flip: historical

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P14.1 | SourceAdapter interface and LocalDatasetAdapter indexing HISTORICAL_PGN_DIR (FR-09) | `backend/app/services/historical` | tests |
| P14.2 | Disabled OnlineAdapter skeleton and a `docs/SOURCES.md` template; no online source enabled (FR-11) | adapter and doc | `rg -n -i "enabled" docs/SOURCES.md` and config check |
| P14.3 | Resolver: name normalization, fuzzy matching, uniqueness rule, filters (FR-09, FR-10) | resolver | tests: unique, same-pair ambiguous, `Last, First` and `First Last`, no match |
| P14.4 | Search and import endpoints; import uses the same PGN validator, stores source metadata, starts analysis (FR-11) | routes | contract tests |
| P14.5 | SOURCE_UNAVAILABLE with upload still working (FR-09) | routes | test |
| P14.6 | Flip: historical | `.env.real` | historical absent from the mock list; Prompt 5 historical specs pass unchanged in both modes |

## Prompt 15: Hardening and release

| ID | Deliverable | Evidence | Verify |
|---|---|---|---|
| P15.1 | MSW and the MOCK DATA banner absent from production builds; mock mode still works for development | frontend build config | build and inspect the bundle; `make e2e-mock` |
| P15.2 | Contract coverage test: every operationId has a contract test (NFR-06) | backend tests | `make test` |
| P15.3 | Route-matrix test: every ID-taking route called with another user's IDs returns 404 or 401, never 200 (NFR-05) | backend tests | `make test` |
| P15.4 | Upload-limit tests, strict CORS, rate limits (NFR-04) | backend | tests |
| P15.5 | pip-audit, npm audit and a secret scan in CI (NFR-04) | `.github/workflows/` | open the file |
| P15.6 | `docs/PERF.md` with machine specs, wall time, time per position, peak memory and the NFR-01 verdict (NFR-01) | `docs/PERF.md` | file has real numbers; re-run the benchmark and compare |
| P15.7 | Backup script and tested restore; migrations upgrade and downgrade on an empty database (NFR-08) | `scripts/backup.sh`, tests | run the restore test |
| P15.8 | Clean-machine script following the README (NFR-08) | script and README | run it |
| P15.9 | Seed script and `docs/DEMO.md` per Implementation Plan section 12 | files | run the seed script |
| P15.10 | `docs/TRACEABILITY.md` mapping every FR and NFR to code and test, with an honest GAP list (NFR-09) | file | spot-check 5 rows against the code |
| P15.11 | `docs/RELEASE_CHECKLIST.md` with evidence or HUMAN for each item (FR-18) | file | read it |
| P15.12 | `make test`, `make e2e-mock` and `make e2e-real` all green | repository | run all three |

## H: Items only a person can confirm

Mark these HUMAN. Never mark them DONE. They do not count in the percentages.

| ID | What the person must do |
|---|---|
| H1 | Read `docs/openapi.yaml` and confirm no needed endpoint or field is missing |
| H2 | Compare stored engine results with a hand-run Stockfish on 10 of their own positions (depth 12, one thread) |
| H3 | Re-verify 20 published puzzles at depth 24; none may have a second winning move |
| H4 | Have a strong player rate 20 explanations: correct, misleading or wrong |
| H5 | Take 20 real LLM outputs, insert one error in each, and confirm the validator rejects all |
| H6 | Compare labels on 3 of their own games with a trusted site's analysis and calibrate D4 |
| H7 | Benchmark a real 40-move game on their own hardware against the 60-second target |
| H8 | Follow the README on a fresh machine |
| H9 | Watch three players go from upload to a solved puzzle without help |
| H10 | Read the terms of any online game source before enabling it |

---

# Part 4: Report template

Create `docs/STATUS_REPORT.md` with exactly these sections.

```text
# ChessMind AI Status Report
Date: <date>   Commit: <hash>   Branch: <name>   Working tree clean: <yes/no>
Toolchain: node <v>, python <v>, docker <v>, stockfish <id name or MISSING>

## Headline
- Overall strict: <x>%   Overall lenient: <y>%   (HUMAN items excluded: <n>)
- MVP gate (all Must requirements DONE and all domains real): YES / NO
- Furthest completed prompt: <n>   First prompt with unfinished work: <n>

## Domain mode
| Domain | Mocked or real | Evidence |
(auth, games, analysis, explanations, coach, puzzles, learning, historical)

## Per prompt
| Prompt | DONE | PARTIAL | MISSING | BROKEN | UNVERIFIED | HUMAN | Strict % | Lenient % |

## Requirements
| Req | Priority | Status | Blocking items |

## Items not DONE
| ID | Status | What is wrong | Command run | Decisive output line |

## Fakery and risk findings
<stubs, skipped tests, hardcoded chess facts, mock code in production paths, secrets, direct fetch calls, or "none found" with the searches run>

## Top 5 blockers
1. ...

## Continuation prompt
<Paste-ready prompt: name the prompt to continue from, tell the next agent to read AGENTS.md, docs/DECISIONS.md and docs/PROJECT_STATUS.md, list exactly the unfinished item IDs with their descriptions, and require it to finish by re-running the checks for those items and reporting commands and output.>
```

---

# Appendix A: Operations the contract must contain

Paths are relative to `/api/v1`. Anything else listed in SDD section 7 must also be present.

| Domain | Operations |
|---|---|
| auth | POST /auth/register, POST /auth/login, POST /auth/logout, GET /auth/me |
| users | DELETE /users/me, GET /users/me/export |
| games | POST /games/upload, GET /games, GET /games/{id} |
| analysis | POST /games/{id}/analysis, GET /games/{id}/analysis, GET /analysis-jobs/{id}, POST /analysis-jobs/{id}/retry, POST /analysis-jobs/{id}/cancel |
| explanations | GET /games/{id}/explanations, POST /explanations/{id}/retry |
| coach | POST /coach/chat |
| puzzles | POST /games/{id}/puzzles/generate, GET /puzzles/next, POST /puzzles/{id}/hint, POST /puzzles/{id}/attempts |
| learning | GET /learning/profile |
| historical | POST /historical-games/search, POST /historical-games/{candidate_id}/import |
| health | GET /health |

# Appendix B: Contract completeness script

Run from the repository root (needs PyYAML). It prints one MISSING line per absent operation.

```text
python - <<'EOF'
import yaml
spec = yaml.safe_load(open('docs/openapi.yaml'))
have = set()
for path, ops in spec.get('paths', {}).items():
    p = path.replace('/api/v1', '', 1) if path.startswith('/api/v1') else path
    for method in ops:
        if method.lower() in ('get','post','put','patch','delete'):
            have.add((method.upper(), p))
need = [
 ('POST','/auth/register'),('POST','/auth/login'),('POST','/auth/logout'),('GET','/auth/me'),
 ('DELETE','/users/me'),('GET','/users/me/export'),
 ('POST','/games/upload'),('GET','/games'),('GET','/games/{id}'),
 ('POST','/games/{id}/analysis'),('GET','/games/{id}/analysis'),
 ('GET','/analysis-jobs/{id}'),('POST','/analysis-jobs/{id}/retry'),('POST','/analysis-jobs/{id}/cancel'),
 ('GET','/games/{id}/explanations'),('POST','/explanations/{id}/retry'),
 ('POST','/coach/chat'),
 ('POST','/games/{id}/puzzles/generate'),('GET','/puzzles/next'),
 ('POST','/puzzles/{id}/hint'),('POST','/puzzles/{id}/attempts'),
 ('GET','/learning/profile'),
 ('POST','/historical-games/search'),('POST','/historical-games/{candidate_id}/import'),
 ('GET','/health'),
]
for m, p in need:
    if (m, p) not in have:
        print('MISSING', m, p)
print('checked', len(need), 'operations')
EOF
```

If the contract names a path parameter differently (for example `{game_id}` instead of `{id}`), treat that as a match and note it; the script only flags absent operations for a human to read.
