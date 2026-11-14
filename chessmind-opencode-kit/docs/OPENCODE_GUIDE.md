# Working on ChessMind AI with opencode

## What is in this kit

| File | What it does |
|---|---|
| opencode.json | Project settings: loads DECISIONS.md and PROGRESS.md into every session, and sets safe command permissions |
| .opencode/agents/ | Seven agents. Two builders (frontend, backend) and five helpers (qa-runner, reviewer, contract-guard, chess-verifier, auditor) |
| .opencode/commands/ | Slash commands: /setup, /p1 to /p15, /status, /gate, /commit, /audit |
| docs/GATES.md | Your human checks for each prompt |
| docs/AGENTS_ADDENDUM.md | Extra rules that /setup appends to AGENTS.md |

AGENTS.md is read by opencode automatically in every session. Every command in this kit runs in the right builder agent, so you only type the slash command.

## One-time setup

1. Unzip the kit into the repository root (it adds opencode.json, .opencode/ and three docs files).
2. In a terminal in the repo, run opencode --version and write the version down. Start opencode in the repo folder.
3. Type /setup and let it finish. It appends the working rules to AGENTS.md, creates docs/PROGRESS.md and docs/CONTRACT_REQUESTS.md, and sets merge rules for them.
4. Test the guardrails once by hand. Press Tab until the frontend agent is selected and ask it to create a file under backend/. It must refuse. Then ask any agent to run git push. It must refuse.
5. Commit the kit: git add -A, then git commit -m "Add opencode kit".

## The loop for every prompt (about 4 steps)

1. Start a fresh session (/new). Run /status for a 8-line summary of where you are.
2. For risky prompts (6, 9, 10, 11), plan first: press Tab to the plan agent and say "Read .opencode/commands/p9.md and write an implementation plan. Do not edit anything." Read the plan, fix anything you disagree with, then run the command.
3. Run /p<N>. The builder agent plans, builds, then delegates: contract-guard checks the API, qa-runner runs the checks, reviewer reviews the diff, and chess-verifier checks engine results where it matters. The builder then writes its report.
4. You do the gate: /gate <N> prints your checklist. When it passes, run /commit <N> "short summary" and approve the commit when opencode asks.

Rules that save time and money:
- One prompt per session. A fresh session reads AGENTS.md, DECISIONS.md and PROGRESS.md and is ready. Long sessions get slower and forget early instructions. Use /compact only if a single prompt runs long.
- If a result looks wrong, use /undo to roll back the last step instead of arguing with the agent.
- Never accept "all tests pass" without the qa-runner table in the report.
- If an agent wants to edit docs/openapi.yaml, opencode asks you. Say yes only if the reason is real, and make sure it is also written in docs/CONTRACT_REQUESTS.md.

## Models

The kit does not choose a model, so every agent uses the one you have configured. A sensible split, if your provider offers several:
- A stronger model for planning, for the reviewer, and for backend prompts 9, 10, 11 and 12 (engine math, jobs, validator, puzzle verification).
- A cheaper, faster model for UI prompts 1 to 5 and for qa-runner.
To pin a model for an agent, add a line such as model: provider/model-name to the top of its file in .opencode/agents/. Use /models to see what you have.

## Optional: two lanes in parallel

Only do this after Prompt 1 works, and only if you can review quickly. Your review time, not the agents, is the bottleneck, so do not run more than two or three lanes.

Why it works: the frontend and the backend touch different folders, and the contract (docs/openapi.yaml) already exists from Prompt 0. The two lanes meet only at the "flip" step.

Set up (PowerShell, from the repo root):
  git worktree add ..\chessmind-backend -b lane/backend
  cd ..\chessmind-backend
  opencode
In the main folder keep working on the frontend. In the backend folder press Tab to the backend agent.
Check git worktree list shows both. If git worktree fails on your Git, stay in one lane.

Schedule:

| Lane | Order | Notes |
|---|---|---|
| Frontend (main folder) | 1, 2, 3, 4, 5 | Keep sequential: they share the mock layer and the layout |
| Backend (second folder) | 6, then 7 and 8, then 10, 11, 12, 13, 14 | Start 6 as soon as Prompt 0 is committed |
| Engine library (optional third folder) | 9 | Independent of 7 and 8; it needs only Stockfish |

A flip step needs the matching frontend spec to exist:

| Backend prompt | Needs this frontend prompt merged first |
|---|---|
| 7 (auth), 8 (games) | 1 |
| 10 (analysis) | 2 |
| 11 (explanations, coach) | 3 |
| 12 (puzzles) | 4 |
| 13 (learning), 14 (historical) | 5 |

Merge routine, each time a lane finishes a prompt and you pass its gate:
1. Commit in the lane (/commit).
2. In the main folder: git merge lane/backend (opencode will ask you to approve).
3. In the other lane: merge main into it, so both lanes stay current.
4. DECISIONS.md, PROGRESS.md and CONTRACT_REQUESTS.md merge automatically (union merge). A conflict in Makefile or CI files is normal: resolve it by hand or ask the reviewer to list the conflicts.
5. Never edit docs/openapi.yaml in a lane. Add the request to docs/CONTRACT_REQUESTS.md, and apply it in the main folder with approval, then merge it into both lanes.

Agents in different lanes cannot talk to each other. PROGRESS.md and CONTRACT_REQUESTS.md are their shared notes.

Community plugins for worktrees and agent teams exist, but I have not vetted them. Plain git worktrees are enough; if you try a plugin, read it first.

## Safety

- The permission list in opencode.json allows common build and test commands, asks before commits, merges and checkouts, and denies push, reset, clean, deleting files, and docker compose down -v. Do not switch to "allow everything" to save a few approvals.
- Commit after every passed gate. A commit is your undo button.
- opencode can read your .env files unless you stop it; keep real keys out of the repo and use .env.example for the template.

## If something does not load

opencode has two documented configuration styles at the moment (called V1 and V2 in its docs). This kit uses the V1 style, which the docs say the newer version still reads, but I could not check which version you have. If /setup says an agent or command is missing, or opencode reports a config error, paste the error into opencode and say: "Fix opencode.json and the agent files for this opencode version, following the current docs at opencode.ai/docs. Change nothing else."
