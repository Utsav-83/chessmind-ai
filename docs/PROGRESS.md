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
