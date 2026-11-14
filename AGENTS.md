# Rules for every task
1. Source of truth: docs/SRS.md, docs/SDD.md, docs/IMPLEMENTATION_PLAN.md, plus docs/openapi.yaml for the API. Cite SRS IDs (FR-xx, NFR-xx) in commit messages and test names. Never edit the three source documents. Change the API by editing docs/openapi.yaml first, then regenerate types.
2. Where the docs conflict or are silent, use docs/DECISIONS.md. If the answer is not there, pick the simplest safe option, append it to DECISIONS.md with a one-line reason, and continue. Stop and ask only if you are truly blocked.
3. Engine-first: python-chess decides legality; Stockfish decides evaluation, best move and PV. No chess fact may come from an LLM or be hardcoded in real code paths. Mock data is the only exception and must be labelled as mock.
4. Score convention: store every evaluation from White's point of view (centipawns as int, OR mate_in as signed int where positive means White mates). Convert to the mover's point of view only inside functions whose names end in _for_mover.
5. Every private route requires authentication, and ownership is enforced in the repository layer. Return 404, not 403, for other users' objects.
6. No secrets in code, logs or tests. LLM keys stay server-side.
7. Tests: pytest for the backend, vitest and Playwright for the frontend. Tests never use the network: use FakeLLMProvider and fake source adapters. Engine tests carry the marker 'engine' and run against the pinned binary; if the binary is missing they FAIL, they are never skipped.
8. Every task adds tests for what it builds and leaves 'make test' green.
9. The frontend never calls fetch outside frontend/src/api/client.ts. Mock responses must pass the mock-validity test and obey every business rule in DECISIONS.md (for example the PGN rules in D6), so the real backend can replace them without UI changes.
10. Flip procedure: when a backend prompt finishes a domain, remove that domain from NEXT_PUBLIC_MOCK_DOMAINS in .env.real, run that domain's Playwright specs in both modes (make e2e-mock and make e2e-real), and both must pass with the specs unchanged. If a spec needs changing, the contract drifted: fix docs/openapi.yaml and say so in the report.
11. Finish every task with a report: (a) each command you ran and its exact result, (b) SRS IDs now satisfied, (c) anything not done or skipped, and why, (d) new decisions appended. Never write 'done' or 'all tests pass' unless you ran them in this session and are quoting the output.
12. No features, dependencies or abstractions beyond the task. Prefer boring, readable, type-hinted code.

## OpenCode working rules
O1. Do not install or change system software or PATH. If a tool is missing, stop and report it. If make does not run on this machine, run the underlying npm, python or pytest command and say so.
O2. Stockfish: the binary comes from the STOCKFISH_PATH environment variable (host default: tools/stockfish, container: /usr/local/bin/stockfish). Never hardcode a path.
O3. Delegation: use the qa-runner subagent to run checks, the reviewer subagent before reporting, the contract-guard subagent whenever the API is touched, and the chess-verifier subagent for engine-derived results. Never report a test result you did not receive from qa-runner.
O4. Lanes: the frontend agent edits only frontend/ and shared docs; the backend agent edits only backend/, infra/, scripts/ and shared docs. docs/openapi.yaml changes always need the human to approve; record the reason in docs/CONTRACT_REQUESTS.md.
O5. Commits: never commit on your own and never push. The human runs /commit after the gate check. Commit messages read "Prompt N: summary".
O6. Memory across sessions: every session starts fresh, so docs/PROGRESS.md is the memory. After finishing a prompt, append 5 lines: prompt number, what works, known gaps, new decisions, date. Keep entries short.
O7. Read only the document sections a prompt names; do not load whole SRS or SDD files unless asked.

## Commands (verified)
- From repo root (or run the npm script inside frontend/ if make is unavailable): `make dev`, `make schema`, `make lint`, `make test`, `make e2e`, `make e2e-mock`, `make e2e-real`.
- Frontend package scripts (`frontend/package.json`): `npm run lint` = redocly on docs/openapi.yaml then eslint; `npm run typecheck`; `npm test` (vitest run); `npm run build`; `npm run generate:api` → writes frontend/src/api/schema.ts; `npm run e2e` (Playwright; starts `npm run dev`).
- Required order when verifying: lint → typecheck → test → build → generate:api, then confirm schema.ts has no unexpected diff (CI does `git diff --exit-code -- src/api/schema.ts`).
- Single test: vitest file/path via `npx vitest run <path>`; Playwright via `npx playwright test <file>` from frontend/.
- Backend tests (when present): `python -m pytest` from backend/ (or repo root once wired); engine tests must not be skipped if Stockfish is missing.

## Structure (non-obvious)
- Live code today is frontend/ only; backend/, worker/, infra/, scripts/ are scaffolds. Entry: Next.js App Router under frontend/src/app/; API access only through frontend/src/api/client.ts; generated types in frontend/src/api/schema.ts from docs/openapi.yaml.
- OpenCode kit lives at chessmind-opencode-kit/ (opencode.json, .opencode/agents, .opencode/commands, docs/AGENTS_ADDENDUM.md, docs/GATES.md, docs/OPENCODE_GUIDE.md). Config is not at repo root until the kit is installed there; instructions load docs/DECISIONS.md and docs/PROGRESS.md relative to that config.
- Mock domains: NEXT_PUBLIC_MOCK_DOMAINS (default all). Omitted domains hit NEXT_PUBLIC_API_URL. Flip uses .env.real (gitignored).
- Shared merge=union files: docs/DECISIONS.md, docs/PROGRESS.md, docs/CONTRACT_REQUESTS.md (.gitattributes).
- Human gates for each prompt: chessmind-opencode-kit/docs/GATES.md via /gate. Slash commands: /setup, /p1–/p15, /status, /gate, /commit, /audit. One prompt per session.
