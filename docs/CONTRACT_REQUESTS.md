# Contract change requests (append only)

## 2026-11-14 — P0.4 nested explanation and puzzle-generate routes

- **Why:** Appendix A of `docs/PROJECT_STATUS.md` requires `GET /games/{id}/explanations` and `POST /games/{id}/puzzles/generate`. The contract had flat `/explanations` (with `game_id` query) and `/puzzles/generate` (with `game_id` in the body). SDD section 7 does not list either operation, so nothing in the authoritative docs forced the flat form.
- **Change:** Replaced both paths with the nested game-scoped form. `listExplanations` now takes `{id}` as a path parameter (plus page/page_size). `generatePuzzle` takes `{id}` as a path parameter; body is optional and only carries optional `theme`.
- **Callers:** No frontend or backend code called the flat paths yet; mock handlers match with `endsWith` and still resolve. Schema regenerated from the contract.
- **Requester:** P0.4 close-out per audit continuation prompt.
