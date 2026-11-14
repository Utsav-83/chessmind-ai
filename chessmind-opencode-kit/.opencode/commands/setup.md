---
description: One-time project setup for opencode (rules, shared files, merge settings, checks)
agent: build
---
One-time setup for working in opencode. Do these steps, then report. Do not commit and do not install any software.

1. Read AGENTS.md and docs/AGENTS_ADDENDUM.md. If AGENTS.md does not already contain the heading "OpenCode working rules", append the full content of docs/AGENTS_ADDENDUM.md to the end of AGENTS.md. Do not change anything else in AGENTS.md.
2. Create docs/PROGRESS.md if missing, with the heading "# Progress log (newest last)" and one line saying Prompt 0 is complete with the date. Create docs/CONTRACT_REQUESTS.md if missing, with the heading "# Contract change requests (append only)".
3. Create or extend .gitattributes with these lines (keep existing lines):
   docs/DECISIONS.md merge=union
   docs/PROGRESS.md merge=union
   docs/CONTRACT_REQUESTS.md merge=union
4. Make sure .gitignore contains node_modules, .next, .venv, __pycache__, tools/, .env, and the opencode worktree folder name .wt/ . Add anything missing.
5. Check that opencode loaded the project config: list the agents you can see (expect frontend, backend, qa-runner, reviewer, contract-guard, chess-verifier, auditor besides the built-ins) and the custom commands (expect p1 to p15, status, gate, commit, audit). Report anything missing.
6. Run git worktree list and git --version and report the output, so I know worktrees work on this machine.
7. Print the first lines of docs/DECISIONS.md and confirm the Windows rule about not installing software is now in AGENTS.md.
