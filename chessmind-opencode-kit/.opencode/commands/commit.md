---
description: Commit finished work. Usage /commit <prompt number> "<short summary>"
agent: build
---
Commit the current work for Prompt $1 with the summary: $2

Steps: run git status --short and git diff --stat. If anything looks like a secret, a .env file, node_modules, .next, .venv, tools/, or other build output, stop and tell me. Otherwise stage everything with git add -A and commit with the message "Prompt $1: $2". Then print git log --oneline -3. Never push.
