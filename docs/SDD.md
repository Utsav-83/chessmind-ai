CHESSMIND AI
System Design Document (SDD) | Version 1.0

Purpose: Define the technical architecture and component design that realizes the ChessMind AI requirements.
# 1. Design principles
Engine-first correctness: Stockfish calculates chess evaluations and variations.
LLM as explainer: the LLM teaches from verified facts; it does not authoritatively calculate moves.
Modular adapters: game sources, engine, LLM, and storage can be replaced independently.
Asynchronous processing: game analysis and puzzle verification run as background jobs.
Evidence-based personalization: recommendations derive from recorded games and puzzle attempts, with confidence/sample-size awareness.
Privacy by default: all private resources are scoped to the authenticated user.
# 2. High-level architecture
| Layer | Components | Responsibilities |
| --- | --- | --- |
| Presentation | Next.js/React; chessboard component | Upload, replay, analysis report, puzzles, progress, user interactions. |
| API/application | FastAPI routes, auth, schemas, services | Authentication, authorization, validation, orchestration, response formatting. |
| Domain services | PGN, analysis, game resolver, puzzle, player model | Core business rules and workflow coordination. |
| Chess computation | python-chess; Stockfish UCI worker | Parse/replay positions, evaluate positions, produce PVs, verify puzzles. |
| GenAI | LLM gateway, prompts, output validator | Grounded explanations, summaries, game-aware coaching. |
| Persistence | PostgreSQL; optional pgvector/object storage | Users, games, jobs, analyses, puzzles, attempts, profile, approved knowledge. |
| Infrastructure | Redis/job queue, Docker, logging/metrics | Background jobs, cache, deployment, monitoring. |


# 3. Component design
## 3.1 Frontend
React/Next.js app. Chessboard accepts FEN and emits user moves. Keep board synchronized with selected PGN ply. Use polling, SSE, or WebSocket for job progress.
## 3.2 API layer
FastAPI exposes versioned REST endpoints. Validate schemas, authenticate users, enforce ownership, and delegate long-running work to workers.
## 3.3 PGN ingestion
Validate file type/size, parse using python-chess, verify legal move sequence, normalize headers, create game record, and retain original PGN.
## 3.4 Historical game resolver
Extract player names and optional event/year/date/round/color filters. Search approved source adapters, normalize candidates, rank matches, and request selection when ambiguous. Retrieve and validate selected PGN.
## 3.5 Engine analysis worker
Iterate positions from PGN. Analyze at bounded depth/time or deepen critical positions. Store score, best move, PV, depth, nodes/time, engine version, and side-to-move. Normalize score perspective.
## 3.6 Move classification
Compare evaluations with correct sign handling; handle mate scores separately; apply configurable thresholds for best/good/inaccuracy/mistake/blunder. Store raw loss and label.
## 3.7 Critical-moment detector
Identify large evaluation swings, missed winning chances, tactical transitions, and positions where deeper search changes the assessment.
## 3.8 Explanation service
Build structured context from FEN, played move, best move, evaluations, PV, label, and motifs. Request schema-constrained LLM output. Validate moves and numeric claims; fall back to templates if validation fails.
## 3.9 Puzzle generator/verifier
Extract candidates from blunders/missed tactics or approved datasets. Define side to move/objective; verify solution and defensive resources with engine. Reject ambiguous or unstable candidates unless all valid lines are represented.
## 3.10 Player model/recommender
Aggregate errors and attempts by themes such as forks, pins, hanging pieces, king safety, endgames, and calculation. Incorporate recency, difficulty, counts, and confidence; recommend targeted practice.
## 3.11 Game-aware coach
Answer questions about a selected game using only relevant game/engine context. State when evidence is unavailable rather than inventing facts.
# 4. Key data flows
## 4.1 Uploaded game analysis
User uploads PGN through frontend.
API authenticates user and validates upload.
PGN service parses and validates game, then stores metadata and original PGN.
API creates analysis job and returns job ID.
Worker reconstructs positions, invokes Stockfish, classifies moves, and stores results.
Explanation service generates grounded explanations for key moves.
Frontend displays board, move list, evaluation graph, labels, and explanations.
## 4.2 Historical game analysis
User enters a request such as “Analyze Magnus Carlsen vs Gukesh.”
Resolver searches configured permitted sources using player/event/date filters.
If multiple games match, UI presents event/date/round/result and asks user to choose.
Selected PGN is retrieved, validated, and stored with source attribution.
The same engine-analysis pipeline used for uploads is run.
Report distinguishes source metadata from engine-derived analysis.
## 4.3 Personalized learning loop
Game analyses and puzzle attempts create evidence events.
Theme detector assigns candidate skill tags and confidence.
Player model aggregates recent and historical evidence with sample size.
Recommender selects suitable themes and difficulty bands.
Puzzle attempts update accuracy, hints, duration, and recurring-error evidence.
Profile and recommendations are recalculated after a session or on a schedule.
# 5. Deployment topology
| Runtime | Recommendation |
| --- | --- |
| Frontend | Next.js container or static deployment behind HTTPS. |
| API | Stateless FastAPI container where practical. |
| Worker | Separate Python worker with Stockfish installed; cap concurrency by CPU/memory. |
| Queue/cache | Redis; a database-backed queue is acceptable for a small prototype. |
| Database | PostgreSQL with migrations and automated backups. |
| LLM | External provider through server-side gateway; never expose API key in browser. |
| Observability | Structured logs, job metrics, error tracking, and resource monitoring. |


# 6. Logical database design
| Table | Key fields | Purpose |
| --- | --- | --- |
| users | id PK, email UNIQUE, password_hash, display_name, created_at | Accounts and ownership. |
| games | id PK, user_id FK, source_type, source_name, source_url, players, event, played_at, round, result, pgn_text | Uploaded/retrieved game and attribution. |
| analysis_jobs | id PK, game_id FK, user_id FK, status, engine_name/version, depth/time, multipv, progress, error, timestamps | Asynchronous job tracking. |
| position_analyses | id PK, game_id FK, ply, fen, played_move, eval_before/after, eval_loss, best_move, pv, depth, nodes, label, is_critical | Engine evidence per position/move. |
| explanations | id PK, position_analysis_id FK, model_name, prompt_version, explanation_json, validation_status | Traceable LLM output. |
| puzzles | id PK, source_game_id FK nullable, source_position_id FK nullable, fen, side_to_move, theme, difficulty, solution_json, verification_status | Verified practice tasks. |
| puzzle_attempts | id PK, puzzle_id FK, user_id FK, submitted_moves, is_correct, hints_used, duration_ms, attempted_at | Learning evidence. |
| player_profiles | id PK, user_id FK UNIQUE, theme_stats_json, confidence_json, updated_at | Aggregated player model. |
| recommendations | id PK, user_id FK, puzzle_id FK nullable, theme, reason, priority, status | Personalized learning actions. |
| audit_events | id PK, user_id nullable, event_type, entity_type/id, metadata_json, created_at | Security/operational trace. |


Recommended indexes: games(user_id, created_at), analysis_jobs(status, created_at), position_analyses(game_id, ply), puzzle_attempts(user_id, attempted_at), puzzles(theme, difficulty), and recommendations(user_id, status). Use UUID keys, foreign keys, migrations, and UTC timestamps.
# 7. API design
| Method + endpoint | Purpose | Response |
| --- | --- | --- |
| POST /api/v1/games/upload | Upload PGN | game_id and validation summary |
| GET /api/v1/games | List current user's games | Paginated summaries |
| GET /api/v1/games/{id} | Game detail and moves | Metadata and move list |
| POST /api/v1/games/{id}/analysis | Start analysis | 202 with job_id |
| GET /api/v1/analysis-jobs/{id} | Job progress | Status, progress, error |
| GET /api/v1/games/{id}/analysis | Analysis report | Summary, positions, labels, PVs |
| POST /api/v1/historical-games/search | Search named players | Candidate list and source metadata |
| POST /api/v1/historical-games/{candidate_id}/import | Import selected candidate | Game record and validation |
| GET /api/v1/puzzles/next | Get next puzzle | Puzzle without solution |
| POST /api/v1/puzzles/{id}/attempts | Submit attempt | Correctness and feedback |
| GET /api/v1/learning/profile | Get profile | Theme evidence and recommendations |
| POST /api/v1/coach/chat | Ask about current game | Grounded answer and move references |


All private endpoints require authentication. Enforce object-level authorization in the backend, not just the UI. Use pagination, request IDs, rate limits, and consistent error responses.
# 8. LLM grounding contract
Pass a compact structured context packet: game_id, ply, FEN, side_to_move, played_move, best_move, eval_before, eval_after, PV, move_label, engine_settings, and permitted themes. Require structured output fields such as summary, reason_played_move_is_weak, best_move_idea, concept, PV explanation, confidence, and caveats.
Validate every referenced move against the position and every numeric claim against the engine packet. If validation fails, regenerate once or use a deterministic template. Clearly distinguish engine findings from coaching interpretation.
# 9. Security, privacy, and responsible data use
Use HTTPS; hash passwords; use secure cookies or a carefully managed token strategy.
Validate upload size/type and store files safely; never execute uploaded content.
Enforce ownership in service/repository layer for every private resource.
Keep API keys and database credentials in secret management/environment variables.
Provide user data deletion/export policy; disclose external LLM processing where relevant.
Use only game sources whose terms permit retrieval and processing; preserve attribution and respect rate limits. Public visibility is not blanket permission for automated reuse.
Record model, prompt, engine, and dataset versions for reproducibility.
# 10. Errors and observability
Job states: queued, running, completed, failed, cancelled.
Persist safe error codes and user-facing messages; keep stack traces in protected logs.
Retry transient network/LLM failures with bounded backoff; do not retry invalid PGNs indefinitely.
Monitor API latency, queue wait, engine runtime/crashes, LLM latency/cost, retrieval success, and validation failures.
Provide API/database/queue health checks and worker heartbeat.
# 11. Suggested repository structure
chessmind-ai/  frontend/                 # Next.js pages, components, features  backend/    app/      api/v1/                # REST routes      core/                  # config, auth, logging      models/                # ORM entities      schemas/               # request/response contracts      services/        pgn/ games/ engine/ analysis/        explanations/ puzzles/ learning/      workers/      repositories/    migrations/    tests/  infra/                     # Docker and compose  docs/                      # SRS, SDD, implementation plan  scripts/  .env.example  README.md
# 12. Decisions to finalize
Pin Stockfish version and default analysis budget for target hardware.
Select LLM provider and decide whether to explain every move or only critical moments.
Choose one permitted historical-game source after checking its current terms.
Decide whether authentication is required in the academic prototype.
Calibrate move-label thresholds against a fixed test set.
Define puzzle themes and verification criteria.