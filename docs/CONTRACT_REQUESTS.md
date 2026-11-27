# Contract change requests (append only)

## 2026-11-14 — P0.4 nested explanation and puzzle-generate routes

- **Why:** Appendix A of `docs/PROJECT_STATUS.md` requires `GET /games/{id}/explanations` and `POST /games/{id}/puzzles/generate`. The contract had flat `/explanations` (with `game_id` query) and `/puzzles/generate` (with `game_id` in the body). SDD section 7 does not list either operation, so nothing in the authoritative docs forced the flat form.
- **Change:** Replaced both paths with the nested game-scoped form. `listExplanations` now takes `{id}` as a path parameter (plus page/page_size). `generatePuzzle` takes `{id}` as a path parameter; body is optional and only carries optional `theme`.
- **Callers:** No frontend or backend code called the flat paths yet; mock handlers match with `endsWith` and still resolve. Schema regenerated from the contract.
- **Requester:** P0.4 close-out per audit continuation prompt.

## 2026-11-14 — Prompt 1: Move list on Game

- **Why:** SDD section 7 requires `GET /games/{id}` to return “Metadata and move list”. Prompt 1 acceptance asserts FEN at ply 7 from `fen_after`. The contract had only `pgn_text`.
- **Change:** Added `Move` schema (`ply`, `san`, `uci`, `fen_before`, `fen_after`) and optional `Game.moves` array. Optional so list responses need not embed every move.
- **Callers:** Prompt 1 mock detail endpoint and game page consume `moves`. Human approved this edit in-session.
- **Requester:** Prompt 1 contract-guard.

## 2026-11-15 — Prompt 4: Attempt give_up and solution reveal

- **Why:** Prompt 4 requires a Show solution control that “sends give_up”, and acceptance requires that no response before completion contains the solution (so completion/give_up responses may carry it). The attempt body had no `give_up`, and `Attempt` had nowhere to put a revealed solution after give-up or a correct solve.
- **Change:** Added optional boolean `give_up` to the `submitPuzzleAttempt` request body. Added optional `solution_json` object on the `Attempt` schema (present only when the attempt completes the puzzle or the solver gives up; omitted on wrong attempts, `GET /puzzles/next`, hints, and generate). Also added optional `status` (`incorrect` | `in_progress` | `correct` | `gave_up`) and optional `engine_reply` so a multi-move mock can apply the engine’s forced reply after a correct prefix without revealing the remaining solution moves.
- **Callers:** Prompt 4 mock handlers and puzzle UI send/receive the new fields; `schema.ts` regenerated from the contract. Human approved this edit in-session as part of completing Prompt 4.
- **Requester:** Prompt 4 contract-guard.

## 2026-11-15 — Review-fix pass: five contract changes requested, NOT applied

- **Why:** Review of the uncommitted tree since a42e0a9 found contract gaps. Per working rule O4/AGENTS rule 1, `docs/openapi.yaml` is not edited without the human's approval in the prompt, so these are logged here and the code was made safe in the meantime.
- **Requested changes:**
  1. Remove `solution_json` from the `Puzzle` schema (`docs/openapi.yaml:321`), or restrict it to a non-GET context, so a contract-conforming backend cannot legally return a puzzle solution before completion (P4.4). Mocks already strip it (`stripSolution`).
  2. Give `Attempt.solution_json` (`docs/openapi.yaml:322`) a concrete shape: `{solver_moves: string[], engine_replies: Record<string, string>}` — the UI reads `solver_moves` and the mock serves that shape.
  3. Document the structure of `Explanation.explanation_json` (`docs/openapi.yaml:319`): the panel consumes `engine_facts.{played_move,best_move,pv,eval_before,eval_after,eval_loss,label,ply}` and `coaching.{summary,error,reason_played_move_is_weak,best_move_idea,caveats,is_template}`.
  4. Add an explicit `insufficient_evidence: boolean` to the `CoachReply` response (`docs/openapi.yaml:336`); the UI currently detects it from the magic prefix `Insufficient evidence:` emitted only by the mock.
  5. Define `CoachReply.references` (`docs/openapi.yaml:336`) as an array of ply-number strings. The UI now resolves both ply strings and position-analysis ids, so either format works once decided.
- **Not requested:** `x-puzzle-offset`. The client no longer sends it; `GET /puzzles/next` keeps its server-side "pick the next puzzle" semantics, which needs no contract parameter.
- **Requester:** review-fix pass (reviewer MEDIUM #11, contract-guard MEDIUM #4/#5/#6/#12).

## 2026-11-16 — Five review-fix contract changes APPLIED (human approval)

- **Approval:** Human instructed "just do the 5 review fix" on 2026-11-16 — approval for all five changes listed in the 2026-11-15 section above.
- **Applied:** (1) `Puzzle.solution_json` removed from the schema; (2) `Attempt.solution_json` shaped as `{solver_moves: string[], engine_replies: Record<string, string>}` (both required); (3) `Explanation.explanation_json` documented as `{engine_facts: {played_move, best_move, pv, eval_before, eval_after, eval_loss, label, ply}, coaching: {summary, error?, retryable?, retry?, reason_played_move_is_weak?, best_move_idea?, concept?, pv_explanation?, confidence?, caveats?, is_template?}}`; (4) `CoachReply.insufficient_evidence: boolean` added and made required; (5) `CoachReply.references` defined as ply-number strings (`pattern: '^[0-9]+$'` with a description).
- **Ripple changes (same approval):** `schema.ts` regenerated; mock fixtures conform (Puzzle fixture drops `solution_json`, Explanation fixtures use the documented nested structure, CoachReply fixture gains `insufficient_evidence: false` and a ply-string reference); `coachReply()` now emits `insufficient_evidence`; `CoachPanel` reads the flag with the legacy `Insufficient evidence:` prefix as fallback; `puzzles.test.ts` P4.4 assertions rewritten from `toBeUndefined()` to key-absence (`"solution_json" in … === false`) because the property no longer exists on the `Puzzle` type — same guarantee, one line justified here.

## 2026-11-18 � Prompt 7: explicit auth error responses and typed exportMe (human approval)

- **Approval:** Human approved "Approve both" (explicit error statuses + exportMe schema) on 2026-11-18, with conditions: use the error codes/messages the mock auth handlers already return (adding missing statuses to the mock), every 4xx must use the `{error:{code,message,request_id}}` envelope (422 handler + contract test), document Retry-After on 429 only if the backend sends it, give exportMe real typed fields plus a no-passwords test, log here, and change nothing else.
- **Applied:**
  1. `register`: explicit `409` (code `INVALID_EMAIL`, message "Email already registered" � backend's existing code, also what the mock now returns) and `422` (code `INVALID_EMAIL` / `INVALID_CREDENTIALS` with the mock's messages "Enter a valid email address." / "Password must contain at least 8 characters.").
  2. `login`: explicit `401` (code `INVALID_CREDENTIALS`, message "Invalid email or password"), `422` (same as register), `429` (code `INVALID_CREDENTIALS`, message "Too many login attempts. Please try again later."). The backend does not send a `Retry-After` header on 429, so none is documented (per the approval condition).
  3. `logout`, `getMe`, `deleteMe`, `exportMe`, `deleteMeExport`, `getGame`: explicit `401` (code `UNAUTHENTICATED`; `getMe` documents the mock's message "Sign in is required."). `getGame` also gains explicit `404` (code `NOT_FOUND`, message "Game not found." � mock parity).
  4. `exportMe` `200`: bare `{type: object, additionalProperties: true}` replaced by `UserExport` � required `user` (existing `User` schema) plus typed arrays `games` / `analyses` / `puzzle_attempts` listing exactly the fields `AuthService.export_user_data` returns, with `additionalProperties: false` on the object and its items so no extra (secret) field can appear.
- **Ripple changes (same approval):** backend `request_validation_handler` maps auth field validation errors to the mock's codes/messages; `deps.py` 401 message and `games.py` 404 message aligned to the mock's wording; mock register/login gained the missing 409/401/429 branches and the export handler returns all four keys; `schema.ts` regenerated; new `backend/tests/contract/test_auth_contract.py` validates every new status against the contract, including the 422 envelope and a no-secrets scan of the export.
- **Not changed:** any other path, schema, or response; no `Retry-After` header added (backend sends none).
- **Requester:** Prompt 7 contract-guard (verdict FAIL on missing explicit errors) + human approval.

## 2026-11-25 — Prompt 12 puzzle generation and hint progression (human approved)

- **Approval:** Human approved the required OpenAPI edits on 2026-11-25.
- **Why:** Prompt 12 requires puzzle generation to return verification jobs, server-counted progressive hints, and a real backend response shape shared with the mock frontend. The existing generation operation returned a `Puzzle`, and the hint response did not expose the server-maintained hint count.
- **Change:** Return a `PuzzleGeneration` envelope with `candidate_count` and queued `jobs`; include `hints_used` and `hint_level` in `Hint`; constrain served puzzles to verified status; make `mock` an optional boolean on real/mock shared schemas.
- **Callers:** Backend puzzle API, frontend mock handler and game page; regenerate `frontend/src/api/schema.ts` from the contract.
- **Requester:** Prompt 12 completion; human approval received in-session.
## 2026-11-25 — Prompt 12 explicit puzzle error responses (included in human-approved contract work)

- **Why:** Puzzle handlers must return the shared error envelope for authentication, missing/foreign resources, and illegal move submissions; relying on `default` left these required status codes undocumented.
- **Change:** Document 401 on every private puzzle operation, 404 on missing or other-user resources, and 422 on invalid attempts.
- **Requester:** Prompt 12 contract-guard follow-up; covered by the human approval for Prompt 12 OpenAPI edits.
## 2026-11-25 — Nullable puzzle attempt response fields (included in human-approved contract work)

- **Why:** Wrong and in-progress attempts serialize engine_reply and solution_json as null; non-null OpenAPI schemas rejected valid responses.
- **Change:** Mark both fields nullable in Attempt and regenerate frontend API types.
- **Requester:** Prompt 12 contract-guard review; covered by the human approval for Prompt 12 OpenAPI edits.

## 2026-11-26 — Ply-0 explanation request validation

- **Request:** The explain endpoint accepts a position_analysis_id for ply 0 (no played move), which cannot yield a meaningful explanation; request: reject ply 0 with a validation error, or document the behavior.

## 2026-11-26 — Nullable game reference for integration sync jobs

- **Problem:** `syncIntegrationAccount` returns a `Job`, but an integration sync has no game; the shared `Job.game_id` was required and non-nullable.
- **Change:** Keep `game_id` required but allow null, and add optional nullable `integration_account_id`, set only for `integration_sync`. The sync operation documents polling `GET /api/v1/analysis-jobs/{id}`, which serves all job types.
- **Why safe:** The frontend does not read `Job.game_id`; its game page polls by `job.id` and reads job status/error.
- **Follow-up:** Implement the nullable field in migration 0007 and backend schemas, regenerate `frontend/src/api/schema.ts`, and fix the integration sync mock to return `game_id: null` and the actual `integration_account_id`.
- **Additional contract request:** The backend limits a user to five linked platform accounts, but the connect operation has no documented error code/status for reaching that limit. Specify the intended response code and error code.
- **Requester:** Integration sync contract review.

## 2026-11-27 — Learning progress contract (approved P13)

- **Request:** Add authenticated `GET /api/v1/learning/progress` for puzzle history, theme trends, games excluded for missing `user_color`, and completed activity counts.
- **Change:** Added `LearningProgress` and supporting response schemas; omitted accuracy fields because D18 does not define an aggregation formula. Regenerated `frontend/src/api/schema.ts`.
- **Approval:** Human approved the endpoint and contract change in-session on 2026-11-27.
- **Requester:** P13 learning implementation.
