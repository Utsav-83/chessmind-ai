# ChessMind AI — Bug and Remaining Work Audit

Historical metadata from preceding audit (not current):

Date: 2026-11-26 (Asia/Kolkata)  
Branch: `feature/integrations`  
Commit: `650b5025bd3f395465c6788227a234818a0e93a7`  
Audited folder: `F:/Utsav/01fe24bca037/GenAI/ChessMindsAI`  
Working tree: clean (`git status --short` printed no paths).  
Toolchain: Python 3.11.9; Node v26.13.1; npm 11.20.0; Docker 29.9.3; Compose v5.7.1; pytest 9.2.0; Ruff 0.17.5; mypy 2.4.1; GNU Make 4.4.1.  
Stockfish: `F:/Utsav/01fe24bca037/GenAI/ChessMindsAI/tools/windows/stockfish.exe`; UCI identity: `id name Stockfish 16.1` (exit 0).  
Unverified commands: full backend `python -m pytest -q` (auto-review blocked because fixtures reset schema on `chessmind_test`); direct `alembic upgrade aece323e57a5` / independent `alembic check` / `init_db()` (no approved `chessmind_scratch_*` database); real-mode Playwright (would require starting services); mock Playwright (readiness stalled); exact wrapper checks for the three specified FENs (one wrong-path error and the corrected wrapper run hung; details §6). No secrets or credential values are included.

## Current re-audit (2026-11-27; authoritative for current status)

- Checklist result: **17 DONE, 15 PARTIAL, 11 MISSING, 82 UNVERIFIED / 125**. Strict 13.6%; lenient 19.6%. Full per-item command/result references are in `docs/STATUS_REPORT.md`.
- **Must requirements at level 4: 0/11 verified.** Raw Stockfish UCI startup passed and pure engine tests passed, but neither is a real-engine end-to-end product run. The engine integration test stalled before its body in Windows Proactor loop creation; Docker Desktop pipe access was denied; a `chessmind_test` connection attempt stalled before returning database identity. No DB-backed tests or migrations ran. `chessmind` was not accessed.
- Tool results: frontend lint 0 exit/1 warning; typecheck passed; Vitest 46/46 passed with absolute `STOCKFISH_PATH`; production build passed; backend Ruff clean; mypy **27 errors in 7 files**; pure engine tests 54 passed; static contract coverage/route parity 3 passed. Current Playwright startup did not reach readiness. The saved prior mock run records 31 passed and 1 failed (multi-move pin puzzle).
- Engine-test correction: current source has `@pytest.mark.engine` registration and **no** skip/skipif markers. The current engine pytest attempt hung before test execution, so this audit does not claim a current missing-binary run passed or skipped. Historical progress entries claiming auto-skip are invalid and have been corrected. Separate defect: when `STOCKFISH_PATH` is unset, `EngineConfig.from_env()` resolves the empty string to the repository root; `validate()` incorrectly accepts it (A21).
- Fakery scan correction: **two TODO comments** remain at `backend/app/services/explanation.py:408,492`; `backend/app/workers/main.py:215` catches `NotImplementedError`. No skip/xfail markers were found in the searched Python/TS/JS source files. The previous “no TODOs” claim is false.
- Additional concrete issue: `frontend/src/mocks/handlers.ts:83,282` calls `fetch()` outside `frontend/src/api/client.ts`, contrary to the frontend boundary rule. This was reported, not changed.
- Backend learning and historical route/service files are absent (`P13.1–P13.5`, `P14.1–P14.6` remain missing); `.env.real` still mocks both domains.
- The previous audit below is retained as historical evidence only. Its 3/125 score, old engine/Stockfish availability, earlier mypy/Ruff counts, and old inventory are not current claims.

## Previous audit summary (2026-11-26; superseded by the current audit)

- Confirmed bugs/findings: **2 Critical, 2 High, 6 Medium, 0 Low**. “Bug” includes a verified incorrect mock chess result and verified implementation/test gaps; unverified suspicions are kept out of the count.
- Strict acceptance completion: **3/125 = 2.4%**. Only Appendix B contract completeness, the frontend lint/contract lint gate, and frontend mock-validity tests had direct passing evidence for their corresponding checklist items in this audit. Human-only H1–H10 are excluded. The 125-item denominator is the Part 3 checklist in `docs/PROJECT_STATUS.md`.
- Must requirements at level 4 (real, end-to-end against the real engine with required tests passing): **0/11 = 0% verified**. This is a verification result, not a claim that no underlying feature code exists. The prompt calls these “10 Must requirements” but lists FR-01…FR-08 plus FR-12, FR-13 and FR-18, which is **11** IDs.
- Biggest risk: the UI publishes a mock puzzle as verified even though its “pin” line does not satisfy the recorded verification rule; separately, the actual real-mode puzzle flip has not passed its required browser acceptance run.

## 1. Checks run and results

Commands/results below are from this audit. Environment variables used for DB checks pointed to `chessmind_test`; the effective URL was redacted. The only database check returned `current_database() = chessmind_test`. No command targeted `chessmind`.

| Check | Command / decisive output | Result |
|---|---|---|
| Checkout | Native Git: `rev-parse --show-toplevel`; `branch --show-current`; `worktree list`; `status --short` | Correct folder; `feature/integrations`; HEAD `650b502`; status empty. Other worktrees listed but not inspected. The default Git executable failed with `NtCreateDirectoryObject(\BaseNamedObjects\msys-...): 0xC0000022`; native Git was used read-only. |
| Migrations tests | `python -m pytest tests/test_migrations.py -q` from `backend/`, with `DATABASE_URL` and `TEST_DATABASE_URL` explicitly pinned to test DB | `6 passed, 2 warnings in 8.53s`; includes the test’s `alembic check`. This is not a full suite result. |
| Alembic heads | `python -m alembic heads` from `backend/` | `0008 (head)`; exactly one head. |
| Engine tests | `python -m pytest tests/engine -q`, Stockfish path set | `61 passed, 2 warnings in 11.83s`; no skips reported. |
| Missing engine path | `STOCKFISH_PATH` unset; selected engine test | `1 failed, 2 warnings in 0.40s`; `EngineError: Stockfish binary not found at`. This matches AGENTS rule that engine tests fail when binary is missing. |
| Full backend | `python -m pytest -q` from `backend/` | **Not run**: auto-review rejected because the test fixture drops/resets schema on `chessmind_test`. No attempt was made against `chessmind` or to bypass the gate. |
| Ruff | `python -m ruff check app tests` from `backend/` | `182 errors, 117 fixable / 12 unsafe fixes`. Per-file Ruff counts (JSON output): `app/api/v1/__init__.py` 2; `app/api/v1/coach.py` 3; `app/cli/__init__.py` 1; `app/cli/analyze.py` 16; `app/engine/__init__.py` 2; `app/engine/math.py` 2; `app/engine/uci.py` 35; `app/services/analysis.py` 12; `app/services/coach.py` 17; `app/services/explanation.py` 36; `app/services/job_queue.py` 21; `app/services/llm.py` 7; `tests/engine/test_math.py` 8; `tests/services/test_job_queue.py` 20. |
| Mypy | `python -m mypy app` from `backend/` | `Found 60 errors in 8 files (checked 74 source files)`. Per-file mypy errors: `app/engine/math.py` 1; `app/cli/analyze.py` 4; `app/services/job_queue.py` 11; `app/services/explanation.py` 2; `app/services/coach.py` 5; `app/api/v1/explanations.py` 8; `app/api/v1/coach.py` 6; `app/api/v1/analysis.py` 23. |
| Frontend lint | `npm run lint` from `frontend/` | Exit 0; Redocly and ESLint pass, one ESLint warning: `PuzzlePlay.tsx:242` missing `tryMove` dependency. |
| Frontend types | `npm run typecheck` | Exit 0. |
| Frontend unit tests | `npm test` | `Test Files 5 passed (5); Tests 45 passed (45)` in 2.42s. |
| Frontend build | `npm run build` | First attempt failed with sandbox `EPERM` creating `.next/static/chunks`; elevated retry passed, compiled and rendered 9/9 static pages. Same `tryMove` warning. |
| Contract route parity/coverage | `python -m pytest tests/contract/test_route_parity.py tests/contract/test_contract_coverage.py -q` from `backend/` | `2 passed, 2 warnings in 0.61s`. The route-parity allowlist still marks mounted puzzle/integration routes pending (see bug B-05); therefore this passing test does not prove those paths are exercised by parity. |
| Contract operation count | PyYAML script calling coverage helpers | `OpenAPI operationIds: 34`; `IDs found in contract test sources: 34`; `Uncovered after allowed exceptions: []`. This is source-string coverage, not proof each operation has behavioral HTTP tests. |
| OpenAPI lint | Included in `npm run lint` | Pass (same command above). |
| Appendix B completeness | Python/PyYAML script specified in `docs/PROJECT_STATUS.md` Appendix B | `checked 25 operations`; no `MISSING` lines. Appendix B is the 25-operation core list, while the current full contract has 34 operationIds. |
| Make availability | `make --version` | Failed: `C:\msys64\usr\bin\make.exe` Cygwin runtime `NtCreateDirectoryObject ... 0xC0000022`. Underlying npm/Python commands were used where feasible. |
| Playwright mock | `scripts/e2e-mock.ps1` with port 3006 and mock domains set | **Unverified**: Next opened a listener, but never printed Ready or a Playwright banner; readiness HTTP GET timed out at 10s. The run was stopped after about 35s. No test count/result exists. |
| Playwright real | Not run | **Unverified**: would require starting Docker/services, which the task forbids. No Docker service was started or stopped. |
| Git diff | Native Git `diff --ignore-space-at-eol --stat` | No diff stat; working tree was clean. Git emitted line-ending conversion warnings only. |

### Raw Stockfish truth checks

Stockfish was started directly as a subprocess with `Threads=1`, depth 12. Raw UCI decisive output:

| Position | Raw `info` | Raw `bestmove` | Verdict |
|---|---|---|---|
| `6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1` | `info depth 12 seldepth 2 multipv 1 score mate 1 nodes 240 nps 120000 hashfull 0 tbhits 0 time 2 pv a1a8` | `bestmove a1a8` | Matches expected White mate in 1. |
| After `1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6` (FEN `r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4`) | `info depth 12 seldepth 2 multipv 1 score mate 1 nodes 520 nps 260000 hashfull 0 tbhits 0 time 2 pv h5f7` | `bestmove h5f7` | Matches expected mate in 1. |
| `7k/5Q2/6K1/8/8/8/8/8 b - - 0 1` | `info depth 0 score cp 0` | `bestmove (none)` | Stalemate; Stockfish returns no legal move. |

The same three requested positions were **not successfully checked through the project wrapper**. First attempt used a path relative to `backend/` and failed with `Resolve-Path ... backend\tools\windows\stockfish.exe not found`; the unset-path process then hung until interrupted. Corrected binary path with a depth-20/MultiPV-3 wrapper run also exceeded 60 seconds and was interrupted. Do not infer wrapper equivalence from the raw results. Exact requested wrapper comparison remains unverified; no repeated hidden retry was made.

## 2. Confirmed bug and gap register

| ID | Severity | Area | Title | Evidence | Impact | Suggested fix | Size | Owning prompt |
|---|---|---|---|---|---|---|---|---|
| B-01 | CRITICAL | Puzzle mock correctness | “Pin” puzzle is listed as verified without meeting D9 | `frontend/src/mocks/puzzles.ts:26-38` defaults catalog entries to `verification_status = "verified"`; `:54-63` uses the post-`1.e4 e5` starting FEN and calls the theme `pin`, with solution `g1f3, f1b5`. Direct raw Stockfish depth-20 MultiPV-3 on that FEN: best `g1f3` +26cp, runner-ups `f1c4` +14cp and `b1c3` +14cp; no forced mate. D9 in `docs/DECISIONS.md:10` requires a winning side-to-move line (≥70 WP or mate) and a ≥15 WP gap. Computed project WP: 52.392 vs 51.288, gap 1.104. | Mock calls a non-winning, non-unique opening choice a verified tactical puzzle; it teaches a false chess result and violates D13. | Replace with a correctly engine-verified mock puzzle or mark it unavailable; validate every published mock against D9. | S | P4/P0 (mock data rules) |
| B-02 | CRITICAL | Integration sync integrity | Import can commit a game before its integration mapping is saved | `backend/app/integrations/service.py:326` calls `GameService.upload_game`; `backend/app/services/game.py:109` commits that upload; integration mapping commit occurs later at `service.py:383`. | If mapping insert fails, the game row is committed without its source-account mapping; retry can duplicate it and account unlink cannot reliably clean it up. | Make game creation and integration mapping one transaction or add explicit compensation/idempotency. | M | P12 / integrations backend |
| B-03 | HIGH | Analysis correctness | Terminal positions are sent through analysis loop | `backend/app/services/analysis.py:190` invokes `analyze_position`; loop does not check `board.is_game_over()` before the call (see loop around `:180-210`). The requested Qxf7# is a terminal final position. | Terminal score may be engine-dependent or invalid instead of being derived from the terminal chess state; violates P9.6/NFR-03. | Detect terminal boards before engine invocation and store a deterministic terminal evaluation consistent with White perspective. | M | P9/P10 |
| B-04 | HIGH | Analysis quality | Required critical-moment deeper re-analysis is absent | `backend/app/services/analysis.py:276-279` calls `detect_critical_moments`; no second call at `depth + 4` is present in the analysis path. `docs/DECISIONS.md:6` explicitly requires re-analysis at depth+4 and retaining/relabeling from the deeper result. | Critical labels and evidence can be based on insufficient search depth; FR-06/P9.7 acceptance is incomplete. | Re-analyze selected critical positions at configured depth+4 and add known-answer tests for the retained result. | M | P9 |
| B-05 | MEDIUM | Contract route parity | Pending allowlist masks routes that are already mounted | `backend/tests/contract/test_route_parity.py:23-29` lists `/api/v1/puzzles/`, `/api/v1/integrations/`, and puzzle generation as pending; `backend/app/main.py:106,112-113` registers integrations and puzzle routers. Route parity passed, but those allowlist paths are stale. | A missing or mismatched route in those domains can be hidden as “not built”; the pass is weaker than it appears. | Remove mounted prefixes from the pending list and make the parity test assert that no mounted route is classified pending. | S | P15 |
| B-06 | MEDIUM | Contract tests | Integration contract test still says endpoints are unmounted and checks mostly schema shape | `backend/tests/contract/test_integrations_contract.py:3-5` says routes are not mounted; `:57-91` checks paths, JSON body/schema and delete status shape, not authenticated HTTP behavior. `backend/app/main.py:106` mounts the router. | Contract coverage reports all 34 operationIds found, yet integration behavioral parity (auth, ownership, error/status/header behavior) is not established by this file. | Convert the integration contract suite to exercise the mounted endpoints and assert status, envelope, headers, auth and ownership. | M | P12/P15 |
| B-07 | MEDIUM | Engine tests | Stalemate test does not test stalemate | `backend/tests/engine/test_integration.py:86-94` comments “Actually that's mate” but then uses `7k/8/8/8/8/8/8/7K w - - 0 1` commented “Not stalemate” and only asserts a nonempty best move. Raw Stockfish for the specified stalemate FEN returned `bestmove (none)`. | The test name promises a stalemate assertion but can pass without checking terminal/stalemate behavior; P9.6/P9.8 can regress unnoticed. | Use a real stalemate FEN and assert the engine wrapper’s terminal/no-bestmove behavior explicitly. | S | P9 |
| B-08 | MEDIUM | Analysis math | Accuracy calculation remains a placeholder | `backend/app/engine/math.py:253-261` returns `100.0` for a nonempty classifications list and contains `TODO: implement per D4 accuracy formula`; `rg` found no production call sites, only the definition. | Not currently a live API defect based on the call-site search, but any consumer receives a misleading perfect accuracy. The placeholder is dead/unused code today. | Implement D4 scoring before exposing it, or remove the unused API until defined. | S | P9/P13 |
| B-09 | MEDIUM | Static quality | Backend lint and typecheck gates currently fail | `python -m mypy app`: `Found 60 errors in 8 files`; `python -m ruff check app tests`: `182 errors, 117 fixable / 12 unsafe fixes`. | The backend cannot satisfy its static-quality gate; errors may conceal regressions. Per-file breakdown was not captured, so no finer attribution is claimed. | Triage existing errors by file and make both checks clean, recording baseline and changed-file counts. | M | P15 |
| B-10 | MEDIUM | Release verification | Mock browser readiness hangs before tests | `scripts/e2e-mock.ps1` attempt opened port 3006, but the readiness HTTP GET timed out after 10s and no Playwright banner appeared; stopped after ~35s. | Mock E2E acceptance and any resulting UI behavior remain unknown, including the puzzle flow tied to B-01. | Diagnose the startup/readiness failure and rerun the full mock browser suite with captured output. | M | P15 |

### Known-suspect verdicts

| Suspect | Verdict | Evidence |
|---|---|---|
| Mate-in-one test returned `score_cp=0` | FIXED in the current test expectation; wrapper result itself not fully checked by this audit | `backend/tests/engine/test_integration.py:69-83` now asserts Black’s mate as `score_mate == -1` and best move `d8h4`; current engine subset passed. The exact requested raw test positions were separately checked directly. |
| `test_qxf7_completes_with_7_positions` stored 0 rows | FIXED in current test name/assertions; real pipeline remains unverified | `backend/tests/services/test_job_queue.py:391` is now `test_FR_04_qxf7_completes_with_8_positions`; `:475-476` asserts eight rows and eight engine calls. The test uses patched/fake responses; full backend suite was blocked. |
| Mock puzzle “pin” violates D9 | CONFIRMED | B-01; raw Stockfish MultiPV output and D9 thresholds above. |
| Full-backend mypy is not clean | CONFIRMED | `python -m mypy app` → 60 errors in 8 files. |
| Puzzle routes are under `/api/v1/games/puzzles` instead of `/api/v1/puzzles` | FALSE | `backend/app/api/v1/puzzles.py:22-23` defines `/puzzles` and `/games` routers; `:65-66` defines game puzzle generation. `backend/app/main.py:112-113` mounts them under API prefix. |
| Only auth and games have contract tests | FALSE as worded; behavioral coverage remains incomplete | There are integrations and general contract test files; contract coverage source scan found 34/34 operationIds. Integration test is stale/schema-oriented (`backend/tests/contract/test_integrations_contract.py:3-5,57-91`), so existence is not behavioral sufficiency. |
| Analysis-job and explanation-retry routes are mounted under `/games` | FALSE | `backend/app/main.py:108-110` separately mounts job, explanations, and retry routers. |

## 3. Contradictions between documentation and current evidence

| Document claim | Current evidence / finding |
|---|---|
| `docs/STATUS_REPORT.md:15-16` says auth and games are real and their flips verified; its header reports an older commit/branch/date (`:1-4`). | Current checkout is `feature/integrations` at `650b502`, and this audit did not run either domain’s real Playwright flip. Current `.env.real` does show auth/games absent from mock list, but absence alone is not verification. |
| `docs/STATUS_REPORT.md:57-60` says FR-07, FR-12 and FR-13 are missing and FR-18 done; old report lists Prompt 10 continuation at `:119`. | Current tree contains explanation/coach, puzzle and integration implementation files, but this audit could not run the full backend suite or real-mode e2e. Historical status claim is stale, and the current verification level is unverified. |
| Prior `docs/STATUS_REPORT.md` claimed no TODOs and claimed engine auto-skip. Current scan found two TODO comments and no skip markers. A21 shows empty `STOCKFISH_PATH` resolves to the repo root and `validate()` accepts it; the test itself could not run past Proactor setup, so the older reported no-path failure was not reproduced. |
| Prior `docs/PROGRESS.md:46` said engine tests auto-skip without Stockfish. | Current source has no skip markers. A21 found missing path validation is faulty; the engine test body did not execute in this audit, so no current test result is claimed. |
| `docs/PROGRESS.md` newest P12 note (2026-11-26; see lines around the end of file) says backend implementation exists but real-mode flip is pending and puzzle e2e had 5/7 failures. | `.env.real:58` still includes `puzzles`; current real-mode tests were not run. The note is consistent with current mode, but its old 5/7 test count was not reproduced here. |
| Contract completeness has two different scopes. `docs/PROJECT_STATUS.md` Appendix B defines 25 required core operations; coverage test knows the current full contract’s 34 IDs. | Appendix B printed `checked 25 operations` with no missing entries; static coverage counted 34 OpenAPI IDs and 34 test-source references. These are not contradictory once scope is stated, but a 25-op check must not be reported as full 34-op behavioral coverage. |

## 4. Domain mode

Source values were read without printing any secret-bearing environment variables beyond the requested mock-domain settings.

| Domain | `.env.real` mode | Backend routes found | Engine tests relevant to domain run? | Result |
|---|---|---|---|---|
| auth | Real | Yes (`app/main.py`) | No domain-specific engine test | Real-mode browser flip unverified. |
| games | Real | Yes (`app/main.py`) | Engine subset is not the games HTTP flip | Real-mode browser flip unverified. |
| analysis | Mocked | Yes | Engine suite ran; full job/API suite not run | Mocked, real analysis flip unverified. |
| explanations | Mocked | Yes | No | Mocked. |
| coach | Mocked | Yes | No | Mocked. |
| puzzles | Mocked | Yes | Puzzle engine subset included in `tests/engine` run; no browser flip | Mocked; real flip pending. |
| learning | Mocked | No learning router registered in `app/main.py:102-113` | No | Backend route work missing. |
| historical | Mocked | No historical router registered in `app/main.py:102-113` | No | Backend route work missing. |
| integrations | Not in any listed mock-domain setting | Yes (`app/main.py:106`) | No | Current env lists do not include `integrations`; this is an extra domain outside the eight named by the audit. |

Values: `.env.real:58` = `analysis,explanations,coach,puzzles,learning,historical`; `.env.example:53` = `auth,games,analysis,explanations,coach,puzzles,learning,historical`; `.env.real.example:8` = `analysis,explanations,coach,puzzles,learning,historical`; `frontend/.env.local:6` = `auth,games,analysis,explanations,coach,puzzles,learning,historical`. Thus local example defaults disagree with `.env.real` only by keeping auth/games mocked; integrations is absent from all four.

## 5. Prompt acceptance completion and remaining work

Classification is intentionally conservative: DONE requires this session’s acceptance check; PARTIAL means direct evidence of implementation plus a known failed/incomplete acceptance condition; MISSING is reserved for absent files/routes established by direct checks; UNVERIFIED means the necessary acceptance check could not be established in this session. There are 125 non-human checklist entries (PROJECT_STATUS Part 3); ten H-items are excluded. The per-prompt table gives counts and remaining effort, followed by three concrete next tasks per prompt.

| Prompt | DONE | PARTIAL | MISSING | UNVERIFIED | Effort | Reason |
|---|---:|---:|---:|---:|---|---|
| P0 | 3 | 0 | 0 | 8 | M | Contract lint/completeness/mock validity passed; shell smoke and schema-diff/CI checks not verified. |
| P1 | 0 | 0 | 0 | 7 | S | Auth/upload/game UI browser acceptance not run. |
| P2 | 0 | 0 | 0 | 8 | M | Analysis UI acceptance is mocked; browser run did not reach test discovery. |
| P3 | 0 | 0 | 0 | 5 | S | Explanation/coach accessible interaction acceptance not run. |
| P4 | 0 | 0 | 0 | 6 | M | Mock suite not reached; mock puzzle D9 violation is confirmed. |
| P5 | 0 | 0 | 0 | 6 | M | Learning/historical mock UX acceptance not run; backend routes absent. |
| P6 | 0 | 0 | 0 | 8 | M | Migration unit checks passed, but app/compose/CI acceptance was not all run. |
| P7 | 0 | 0 | 0 | 8 | M | Backend tests were not run full and auth real-mode e2e not verified. |
| P8 | 0 | 0 | 0 | 6 | M | Migration test includes a game-upload check, but full upload contract and real-mode flip were not verified. |
| P9 | 0 | 0 | 0 | 11 | M | Engine suite passed, but wrapper truth comparison hung; terminal test is weak and D5 deeper pass is absent. |
| P10 | 0 | 0 | 0 | 10 | L | Full DB-backed analysis/worker acceptance blocked; qxf7 row test is mock-engine. |
| P11 | 0 | 0 | 0 | 9 | L | LLM/explanation/coach full backend adversarial suite not run. |
| P12 | 0 | 0 | 0 | 7 | L | Backend engine subset passed, but full API suite and real puzzle flip are unverified; mock fixture fails D9. |
| P13 | 0 | 0 | 5 | 0 | L | Learning service/routes are absent and the domain remains mocked. |
| P14 | 0 | 0 | 6 | 0 | L | Historical router, service adapters and source template are absent from this checkout. |
| P15 | 0 | 0 | 5 | 7 | L | Five required release artifacts are absent; remaining security/release gates were not verified. |
| **Total** | **3** | **0** | **16** | **106** |  | **3/125 = 2.4% strict** |

Missing evidence: `rg --files backend/app/services backend/app/api/v1 | rg 'histor|learn'` returned no paths; `Test-Path` returned `False` for `backend/app/api/v1/learning.py`, `backend/app/api/v1/historical.py`, `docs/PERF.md`, `scripts/backup.sh`, `scripts/seed.py`, `docs/DEMO.md`, `docs/TRACEABILITY.md`, and `docs/RELEASE_CHECKLIST.md`. `scripts/clean.ps1` exists, so P15.8 remains UNVERIFIED rather than MISSING.

**Next three tasks per prompt (checklist item IDs):**

| Prompt | Next three concrete tasks |
|---|---|
| P0 | P0.5 regenerate schema and verify no diff; P0.6 prove no direct frontend fetch; P0.8 get smoke e2e readiness and navigation checks passing. |
| P1 | P1.3 run PGN-rule unit cases; P1.5 verify ply-7 FEN replay; P1.6 run keyboard/responsive/axe acceptance. |
| P2 | P2.1 run progress/fail/retry/cancel e2e; P2.5 verify SAN PV and best arrow; P2.6 verify summary and engine footer. |
| P3 | P3.2 exercise all validation states and retry; P3.3 verify referenced-move jumps; P3.5 run axe checks. |
| P4 | P4.1-4.3 run interaction/hints/keyboard acceptance; replace the invalid “pin” catalog fixture; P4.4 run response-leak interception. |
| P5 | P5.1-5.2 verify learning populated/empty states; P5.3-5.5 verify search/filter/import and unavailable state; P5.6 assert synthetic mock dataset count. |
| P6 | P6.1 boot health endpoint on approved scratch/test setup; P6.4 validate compose; P6.5 verify worker image’s pinned Stockfish and checksum. |
| P7 | P7.6 run full user-deletion FK introspection test; P7.7 verify audit redaction/log tests; P7.8 run auth e2e in mock and real modes. |
| P8 | P8.1 execute every D6 upload rejection fixture; P8.3 verify byte-identical PGN persistence; P8.6 run games e2e unchanged in both modes. |
| P9 | P9.6 correct terminal no-engine tests; P9.7 implement/test depth+4 critical reanalysis; P9.8 repair stalemate test and verify all known-answer positions via wrapper. |
| P10 | P10.4 verify transactional replacement and PGN hash; P10.5/P10.6 exercise crash recovery and concurrent workers; P10.8 run real engine Qxf7 full-game pipeline and assert 8 rows. |
| P11 | P11.2 run PGN-header exclusion test; P11.4 run all adversarial validator cases; P11.9 run explanations/coach browser specs in both modes. |
| P12 | P12.1/P12.2 run extraction/verification tests; P12.3 execute known-answer puzzle FENs; P12.7 resolve fixture and pass unchanged mock/real puzzle specs before flipping. |
| P13 | Implement and mount learning API routes (P13.4); implement evidence/recommendation services and tests (P13.1-P13.3); only then complete the learning flip (P13.5). |
| P14 | Add `SourceAdapter`/local dataset (P14.1); write source terms template and keep online adapter disabled (P14.2); implement resolver and its ambiguity/filter cases (P14.3). |
| P15 | Add contract-behavior coverage and remove stale pending routes (P15.2); build cross-user route matrix (P15.3); add security/dependency/secret scans to CI (P15.4-P15.5). |

### Must requirements, level 4

| Requirement | Level-4 verified in this audit? | Evidence / blocker |
|---|---|---|
| FR-01 | No | Backend migration tests are not auth end-to-end tests; real auth Playwright was not run. |
| FR-02 | No | No real-engine upload-to-analysis pipeline run. |
| FR-03 | No | Browser game replay in real mode not run. |
| FR-04 | No | Full analysis jobs suite was blocked; qxf7 test uses patched engine responses. |
| FR-05 | No | Engine unit suite passed, but real stored pipeline labels were not exercised. |
| FR-06 | No | D5 depth+4 implementation absent in live path. |
| FR-07 | No | LLM backend full tests and real-mode flow were not run. |
| FR-08 | No | Real analysis report path not verified. |
| FR-12 | No | Engine subset passed, but route/full suite and real puzzle flip unverified. |
| FR-13 | No | Puzzle interaction real mode not run; puzzle domain remains mocked. |
| FR-18 | No | Audit/ops full backend suite and service health browser/API check not run. |

## 6. Prioritized backlog (dependency order)

1. Replace/fix the mock “pin” puzzle and assert all published mock puzzles satisfy D9 (B-01; P0/P4).
2. Fix missing terminal-position handling before calling the engine (B-03; P9 precedes P10).
3. Implement depth+4 critical-position reanalysis as D5 specifies (B-04; P9).
4. Correct the stalemate fixture/assertions and wrapper terminal behavior (B-07; P9).
5. Make integration game and source mapping atomic/idempotent (B-02; P12 integrations).
6. Remove stale puzzle/integration entries from route parity pending list (B-05; P15.2).
7. Replace the stale integration structural test with HTTP contract behavior tests (B-06; P15.2).
8. Restore mock Playwright server readiness and obtain a full result (B-10; P0-P5).
9. Run backend suite against an approved disposable test database after verifying it cannot target `chessmind`; preserve every failure and skip.
10. Triage and fix the per-file 60 mypy errors and 182 Ruff errors (B-09).
11. Run P9 wrapper known-answer cases at required depth/threads and compare raw UCI to normalized output.
12. Validate D9 puzzle fixtures and backend verification with the pinned production-equivalent Stockfish version.
13. Implement P13 learning services/routes and tests; current `backend/app/api/v1/learning.py` is absent.
14. Implement P14 historical adapters/resolver/routes; current `backend/app/api/v1/historical.py` is absent.
15. Complete P15 release artifacts and real-mode acceptance gates, with no domains flipped until unchanged specs pass in mock and real modes.

## 7. Unverified or blocked commands

- Full backend suite (blocked by auto-review; fixture can reset test schema): `python -m pytest -q` from `backend/`. Run only in a disposable DB environment approved for schema reset; never point it at `chessmind`.
- Direct migration from existing revision: `python -m alembic upgrade aece323e57a5`; unrun because no approved `chessmind_scratch_*` database was available. Separate `python -m alembic check` and `init_db()` on empty scratch DB likewise unrun. Migration test’s own `alembic check` did pass on `chessmind_test`.
- Project-wrapper Stockfish truth checks for exact positions: corrected wrapper invocation exceeded 60 seconds and was interrupted; no final output. The first attempt failed path resolution from `backend/`: `Resolve-Path ... backend\tools\windows\stockfish.exe not found`.
- Mock Playwright: `scripts/e2e-mock.ps1` with `FRONTEND_PORT=3006`, `PORT=3006`, and all mock domains listed; startup did not reach Ready; HTTP probe timed out at 10s; run stopped at about 35s. No Playwright result.
- Real Playwright: not run because services were not already reachable; starting Docker was prohibited.
- `make --version`: unavailable through configured Cygwin runtime (`NtCreateDirectoryObject ... 0xC0000022`); underlying npm and Python commands were used.
- Per-file Ruff/mypy counts were captured in this audit and are listed in §1.

## 8. What this audit did not check

- Did not run the full backend suite, any API/worker flow against a live service, or any migration mutation outside the migration tests. Did not connect to or modify `chessmind`; verified migration tests used `chessmind_test` only.
- Did not start/stop Docker, kill processes, install tools, or inspect other worktree contents. Did not run real-mode Playwright.
- Did not perform a complete secret/token scan of repository history or logs; no secret values were printed. No claim of “no secrets” is made.
- Did not exhaustively prove ownership/auth on every endpoint, every FK deletion behavior, CORS/Origin/rate-limit edge cases, transaction races, all LLM timeout paths, or frontend/backend response parity for every field. Integration and route-parity gaps above are specifically confirmed; other such properties remain unverified.
- Did not inspect every file for every TODO/commented-out block, every shell-script line ending, or every CI/Docker/Compose/Stockfish version/hash discrepancy. No broad “none found” claim is made.
- Did not rerun all 16 prompt-specific acceptance suites. The P0–P15 counts deliberately treat unchecked items as UNVERIFIED; the strict percentage therefore measures evidence achieved in this audit, not feature-code existence or historical completion.
- Did not verify the ten HUMAN items H1–H10; they are excluded from the completion percentage by the source checklist.




