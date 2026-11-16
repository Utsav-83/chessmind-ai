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
