# ChessMind AI: primer (read this first, before touching any code)

## 1. What the product is
A chess coach for one player. The player uploads a game (PGN). The app replays it, has the Stockfish engine analyze every position, labels each move (best, good, inaccuracy, mistake, blunder), finds the critical moments, and explains them in plain language. From the player's own mistakes it builds engine-verified puzzles, tracks which themes the player keeps getting wrong, and recommends practice. The player can also fetch a historical game by player names and ask a game-aware coach questions.

## 2. The one rule
**The engine decides chess facts. The LLM only phrases them.**
- python-chess decides legality. Stockfish decides evaluation, best move and principal variation (PV).
- The LLM receives a packet of engine facts and may mention only moves, numbers and pieces that appear in the packet. A validator rejects anything else and falls back to a template.
- No real code path hardcodes a chess fact. Mock data is the only exception and is always labelled MOCK DATA.

## 3. Parts and data flow
Frontend (Next.js, TypeScript, Tailwind, react-chessboard, chess.js, recharts) calls one typed client (frontend/src/api/client.ts) generated from docs/openapi.yaml. Backend (FastAPI, SQLAlchemy, Alembic, PostgreSQL) stores users, games, analyses, puzzles and progress. A separate worker takes jobs from a database queue and drives Stockfish over UCI through python-chess. Flow: upload, validate with python-chess, store the original PGN unchanged, press Analyze, a job is queued, the worker analyzes each position once, results are stored, the UI draws the board, graph and labels, an explain job asks the LLM and validates its answer.

## 4. Build strategy: frontend first, mocks, contract, flip
- Prompts 0 to 5 build the whole UI against mock data (MSW). Prompts 6 to 14 build the real backend one domain at a time. Prompt 15 hardens and releases.
- docs/openapi.yaml is the single contract. Types are generated from it. Mocks and backend must both match it. Change the contract only with human approval and log the reason in docs/CONTRACT_REQUESTS.md.
- NEXT_PUBLIC_MOCK_DOMAINS lists the domains still mocked: auth, games, analysis, explanations, coach, puzzles, learning, historical. A domain is "flipped" to real only after it is removed from .env.real AND its Playwright specs pass unchanged in both modes (e2e-mock and e2e-real).
- A banner reads MOCK DATA while any domain is mocked.

## 5. Repository map
frontend/ (UI, mocks in frontend/src/mocks, e2e in frontend/e2e) | backend/ (API, worker, engine and analysis services, tests) | infra/ (Docker Compose) | scripts/ (benchmark, golden files, environment check) | tools/ (local Stockfish, not committed) | docs/ (SRS.md, SDD.md, IMPLEMENTATION_PLAN.md, DECISIONS.md, openapi.yaml, PROGRESS.md, CONTRACT_REQUESTS.md, PROJECT_STATUS.md, GATES.md, ENVIRONMENT.md, prompts/) | AGENTS.md (rules).

## 6. Invariants that must never break
1. Evaluations are stored from White's point of view: centipawns as an int, or mate_in as a signed int where positive means White mates. The sign is flipped to the mover's view only inside functions whose names end in _for_mover.
2. Each position is analyzed once. A game of N plies costs N+1 engine calls, because eval_after of ply n equals eval_before of ply n+1.
3. Terminal positions (checkmate, stalemate, insufficient material) are never sent to the engine.
4. The original PGN text is stored byte for byte and never modified by analysis or retries.
5. Every private route requires authentication and ownership checks in the repository layer; other users' objects return 404.
6. A puzzle's solution is never sent before the puzzle is solved or given up.
7. Free-text PGN headers are never sent to the LLM.
8. The learning profile counts only the user's own side (games.user_color).
9. Tests never use the network; engine tests fail, never skip, when Stockfish is missing; the binary path comes from the STOCKFISH_PATH environment variable.
10. Never report a result you did not get from a command you ran.

## 7. Decisions in one line each (full text in docs/DECISIONS.md)
D1 auth required (argon2id, JWT in httpOnly cookie) | D2 database-backed job queue | D3 pinned Stockfish, fixed depth, one thread in tests | D4 win-probability labels (best/good/inaccuracy/mistake/blunder) with config thresholds | D5 critical moment rules | D6 PGN upload rules (one game, 256 KB, UTF-8, standard chess) | D7 LLM gateway with fake provider for tests | D8 historical source via adapter, local dataset only | D9 puzzle verification (winning and unique best move) | D10 rule-based themes | D11 player model (own side, recency, confidence) | D12 frontend stack | D13 mock data rules.

## 8. Where we are
Read docs/PROGRESS.md (newest entries last) and run git log --oneline -10. The prompt sequence is in docs/prompts/. Never assume a prompt is done because an earlier report says so; check the files and run the tests.

## 9. How to work on every prompt
Read docs/prompts/_workflow.md. In short: check the contract, plan briefly, build in small steps, run the tests after each step, QA and review as separate labelled steps, fix findings, append 5 lines to docs/PROGRESS.md, report with real command output, do not commit.

## 10. Glossary
PGN: text format of a chess game. FEN: text description of one position. SAN: move notation like Qxf7#. UCI: protocol used to talk to engines. ply: one move by one side (a 40-move game has 80 plies). centipawn (cp): 1/100 of a pawn, the engine's score unit. PV: the engine's best line of play. MultiPV: asking the engine for several best lines. Mate-in-N: a forced checkmate in N moves. Flip: switching a domain from mock to real. Contract: docs/openapi.yaml.
