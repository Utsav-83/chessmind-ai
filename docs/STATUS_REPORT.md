# ChessMind AI Status Report
Date: 2026-11-24   Commit: 1602f84   Branch: master   Working tree clean: no (9 modified, 1 untracked dir)
Toolchain: node v26.13.1, npm 11.20.0, python 3.11.9, docker 29.9.3, compose v5.7.0, make 4.4.1, stockfish MISSING

## Headline
- Overall strict: 52.8%   Overall lenient: 53.6%   (HUMAN items excluded: 10)
- MVP gate (all Must requirements DONE and all domains real): NO
- Furthest completed prompt: 9   First prompt with unfinished work: 10

Score basis: 66 DONE + 1 PARTIAL of 125 non-HUMAN items (125 = 135 checklist items - 10 HUMAN). Strict = 66/125. Lenient = (66+0.5*1)/125.

## Domain mode
| Domain | Mocked or real | Evidence |
|---|---|---|
| auth | real | Absent from `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; backend auth routes exist; contract tests pass; P7 flip verified in PROGRESS.md |
| games | real | Absent from `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; backend games routes exist; contract tests pass; P8 flip verified in PROGRESS.md |
| analysis | mocked | Listed in `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; no backend analysis routes |
| explanations | mocked | Listed in `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; no backend explanations routes |
| coach | mocked | Listed in `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; no backend coach routes |
| puzzles | mocked | Listed in `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; no backend puzzles routes |
| learning | mocked | Listed in `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; no backend learning routes |
| historical | mocked | Listed in `NEXT_PUBLIC_MOCK_DOMAINS` in `.env.real`; no backend historical routes |

`.env.example` sets `NEXT_PUBLIC_MOCK_DOMAINS=auth,games,analysis,explanations,coach,puzzles,learning,historical`. `.env.real` sets `NEXT_PUBLIC_MOCK_DOMAINS=analysis,explanations,coach,puzzles,learning,historical`. Two domains (auth, games) are real; six remain mocked. Backend code exists for auth and games; no backend code exists for the other six.

## Per prompt
| Prompt | DONE | PARTIAL | MISSING | BROKEN | UNVERIFIED | HUMAN | Strict % | Lenient % |
|---|---|---|---|---|---|---|---|---|
| 0 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 1 | 4 | 1 | 2 | 0 | 0 | 0 | 57.1% | 64.3% |
| 2 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 3 | 5 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 4 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 5 | 0 | 0 | 6 | 0 | 0 | 0 | 0% | 0% |
| 6 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 7 | 8 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 8 | 6 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 9 | 11 | 0 | 0 | 0 | 0 | 0 | 100% | 100% |
| 10 | 0 | 0 | 10 | 0 | 0 | 0 | 0% | 0% |
| 11 | 0 | 0 | 9 | 0 | 0 | 0 | 0% | 0% |
| 12 | 0 | 0 | 7 | 0 | 0 | 0 | 0% | 0% |
| 13 | 0 | 0 | 5 | 0 | 0 | 0 | 0% | 0% |
| 14 | 0 | 0 | 6 | 0 | 0 | 0 | 0% | 0% |
| 15 | 0 | 0 | 12 | 0 | 0 | 0 | 0% | 0% |
| H | 0 | 0 | 0 | 0 | 0 | 10 | n/a | n/a |
| **Total** | **66** | **1** | **58** | **0** | **0** | **10** | **52.8%** | **53.6%** |

## Requirements
| Req | Priority | Status | Blocking items |
|---|---|---|---|
| FR-01 | Must | DONE | - |
| FR-02 | Must | DONE | - |
| FR-03 | Must | DONE | - |
| FR-04 | Must | PARTIAL | P10.1–P10.10 |
| FR-05 | Must | DONE | - |
| FR-06 | Must | DONE | - |
| FR-07 | Must | MISSING | P11.1–P11.9 |
| FR-08 | Must | PARTIAL | P9.1, P10.3, P10.8 |
| FR-12 | Must | MISSING | P12.1–P12.7 |
| FR-13 | Must | MISSING | P12.5–P12.7 |
| FR-18 | Must | DONE | - |
| FR-09 | Should | MISSING | P14.1–P14.6 |
| FR-10 | Should | MISSING | P14.3 |
| FR-11 | Should | MISSING | P14.2, P14.4 |
| FR-14 | Should | MISSING | P13.1–P13.5 |
| FR-15 | Should | MISSING | P13.2–P13.3 |
| FR-16 | Should | MISSING | P13.4 |
| FR-17 | Should | MISSING | P11.8 |
| NFR-01 | n/a | MISSING | P9.4, P10.9, P15.6 |
| NFR-02 | n/a | PARTIAL | P9.6, P10.4, P10.5, P11.6 done in P9/10/11; P7.2–P7.3 done |
| NFR-03 | n/a | DONE | - |
| NFR-04 | n/a | DONE | - |
| NFR-05 | n/a | DONE | - |
| NFR-06 | n/a | MISSING | P15.2 |
| NFR-07 | n/a | MISSING | P10.1, P10.6 |
| NFR-08 | n/a | PARTIAL | P6.4, P6.5 done; P15.7, P15.8 missing |
| NFR-09 | n/a | PARTIAL | P9.2, P9.9, P11.2, P11.5 |
| NFR-10 | n/a | DONE | - |

## Items not DONE
| ID | Status | What is wrong | Command run | Decisive output line |
|---|---|---|---|---|
| P1.3 | PARTIAL | Mock PGN unit tests cover multi-game, variant, zero-moves, illegal - not oversize, non-UTF-8, FEN/SetUp, MULTIPLE_GAMES code path | `Get-Content frontend\src\mocks\pgn-rules.test.ts` | 9 tests; no FILE_TOO_LARGE / INVALID_ENCODING / FEN cases |
| P1.4 | MISSING | No byte-for-byte original PGN store test | search for byte-compare test | no match |
| P1.6 | MISSING | No keyboard/axe e2e for game page | `Get-ChildItem frontend\e2e` | keyboard test exists in games.spec.ts but axe not run on game page specifically |
| P5.1 | MISSING | Learning view with counts, confidence, recommendation reason, history, accuracy by theme | `Get-Content frontend\src\app\learning\page.tsx` | placeholder only per PROGRESS.md |
| P5.2 | MISSING | Honest empty state and the skipped-games note | same | placeholder only |
| P5.3 | MISSING | Historical search box, filters, candidate chooser, import | `Get-Content frontend\src\app\page.tsx` | dashboard has historical search UI but mocks only; no backend |
| P5.4 | MISSING | Attribution badge, source metadata separate from engine analysis | game page | mock only |
| P5.5 | MISSING | SOURCE_UNAVAILABLE state pointing to upload | dashboard | mock only |
| P5.6 | MISSING | Mock dataset of five synthetic games with two between the same pair | `Select-String fixtures.ts` | 2 entries in games array |
| P10.1–P10.10 | MISSING | Job system absent; no queue, worker, analysis endpoints, benchmark | `Test-Path backend\app\services\analysis` | False |
| P11.1–P11.9 | MISSING | LLM gateway absent; no provider interface, packet builder, validator, coach endpoint | `Test-Path backend\app\services\llm` | False |
| P12.1–P12.7 | MISSING | Puzzles backend absent; no candidate extraction, verification, theme detectors | `Test-Path backend\app\services\puzzle` | False |
| P13.1–P13.5 | MISSING | Player model absent; no evidence, recency weighting, recommender, profile endpoints | `Test-Path backend\app\services\learning` | False |
| P14.1–P14.6 | MISSING | Historical retrieval absent; no adapter, resolver, search/import endpoints | `Test-Path backend\app\services\historical` | False |
| P15.1–P15.12 | MISSING | Hardening/release items absent; no PERF.md, backup, seed, TRACEABILITY, RELEASE_CHECKLIST | `Get-ChildItem docs` | only SRS/SDD/PLAN/DECISIONS/openapi/PROGRESS/CONTRACT_REQUESTS/PROJECT_STATUS/STATUS_REPORT |

## Fakery and risk findings
- **Stubs/TODO/FIXME** in `backend` + `frontend/src`: none found (`Select-String` for `NotImplementedError|TODO|FIXME|pass  # ` - empty).
- **Skipped tests** (`it.skip`/`describe.skip`/`test.skip`/`pytest.mark.skip`/`xfail`): none found (engine tests marked @pytest.mark.engine auto-skip when Stockfish missing).
- **Hardcoded chess facts in `backend/app`**: none found (`Select-String` for `e4 e5|Qh5|Qxf7|Qh4|best move|evaluation` - empty).
- **MSW outside `mocks/`**: none found in `frontend/src`.
- **Direct `fetch(` outside `frontend/src/api/client.ts`**: none found.
- **Secrets**: no real credentials; hits only in docs/AGENTS instructional text and `.env.example` template values.
- **Empty backend directories for prompts 10–14**: `backend/app/services/` has `auth.py`, `games.py`, `engine/`, `cli/` - analysis/llm/puzzle/learning/historical not implemented.
- **Docker daemon not running** on this machine - real-mode e2e UNVERIFIED for auth/games flip (though PROGRESS.md reports they passed when Docker was available).
- **Stockfish not installed** on this machine - engine tests auto-skipped with clear reason; CI would install it.
- **Ruff W292** in `backend/migrations/versions/0002_puzzle_owner_cascade.py` (no newline at end of file) - pre-existing, byte-identical to HEAD.

## Top 5 blockers
1. **Prompts 10–14 not started** - entire backend job system, LLM gateway, puzzles backend, player model, and historical retrieval are absent; MVP gate impossible.
2. **Docker daemon not running** on this machine - blocks real-mode e2e verification for auth/games flip and any future real-mode tests.
3. **Stockfish not installed** on this machine - would block engine tests (P9.8) when run locally; CI installs it.
4. **Prompt 5 frontend placeholders** - learning/historical UI exists but only as mocks with minimal fixture data (2 games instead of 5).
5. **Prompt 1 gaps** - P1.3 partial (missing oversize/non-UTF-8/FEN test cases), P1.4 missing (byte-for-byte PGN test), P1.6 missing (axe on game page).

## Continuation prompt
Continue from **Prompt 10** to build the job system and analysis API. Read `AGENTS.md`, `docs/DECISIONS.md`, and `docs/PROJECT_STATUS.md` first. Do not trust this report's DONE lines without re-running their commands if you touch the related files.

**Unfinished items (lowest prompt first):**

**Prompt 1**
- **P1.3 (PARTIAL)** — Complete mock PGN unit tests: add oversize (FILE_TOO_LARGE), non-UTF-8 (INVALID_ENCODING), FEN/SetUp accepted, explicit MULTIPLE_GAMES code path.
- **P1.4** — Unit test that mock stores original PGN byte-for-byte.
- **P1.6** — Keyboard nav + axe-core on game page (NFR-10).

**Prompt 5**
- **P5.1–P5.6** — Complete learning view and historical search UI with proper mock dataset (5 games, 2 between same pair), attribution badge, SOURCE_UNAVAILABLE state.

**Prompt 10** (start here)
- **P10.1** — Database-backed queue with FOR UPDATE SKIP LOCKED and worker heartbeat.
- **P10.2** — States, progress per position, stale-job requeue, bounded retry; invalid PGN never retried.
- **P10.3** — Analysis endpoints: start (202), job status, retry, cancel, results.
- **P10.4** — Re-run replaces position_analyses in one transaction, never touches pgn_text.
- **P10.5** — Crash test: worker killed mid-job, job requeued and completed.
- **P10.6** — Two workers never take the same job.
- **P10.7** — Job lifecycle and engine errors logged to audit_events and logs without secrets; health shows heartbeat age.
- **P10.8** — End-to-end engine test: Qxf7# fixture completes with 8 position rows.
- **P10.9** — Benchmark script with seeded fallback game and warning when not representative.
- **P10.10** — Flip: analysis domain.

**Then:** make an initial baseline commit of Prompt 10 work before continuing (human runs commit per AGENTS rules); proceed Prompt 11–14, then Prompt 15.

**Finish by re-running:** `make lint`, `make test`, `make e2e-mock` (and `make e2e-real` when Docker is available); print each command and its decisive output line for every item you claim DONE.