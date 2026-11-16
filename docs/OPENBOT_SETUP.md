# Using OpenBot with ChessMind AI and Nemotron 3 Ultra

Assumption: "OpenBot" here is the local-first desktop workspace from nightly-labs (openbot.run), which runs coding agents on top of CLIs such as OpenCode, Codex and Claude Code, with per-agent workspaces, queues and agent-to-agent messaging. Several unrelated projects share the name. If yours is different, stop and check with the person who helped you.

## 1. Connect the model
- Add a custom OpenAI-compatible endpoint (if OpenBot offers that option). Base URL: https://integrate.api.nvidia.com/v1. Model: nvidia/nemotron-3-ultra-550b-a55b. Key: create and verify an account at build.nvidia.com, then generate an API key. Paste it in OpenBot's settings only, never into the repo or a chat.
- The free NVIDIA endpoint logs what you send. Never include API keys, .env contents or personal data in prompts.
- The OpenRouter version of the model carries a :free suffix and has much tighter request limits.
- Free-endpoint rate limits are not published where I looked, so test them (section 4).

## 2. First run: probe what loads
Paste docs/prompts/_probe.md into a new agent. Read the answers:
- It sees no .opencode commands or sub-agents: the opencode kit is not active. That is fine. Use the prompt files in docs/prompts/ instead (section 3).
- Its workspace is not the repository root: fix this before anything else. Agents in OpenBot have their own workspace folder, so point it at the repo, or work in a git worktree of the repo.
- It does not ask before running commands or editing: the opencode permission rules are not enforced. Turn on approval prompts in OpenBot if it has them, and keep the "never without asking" rules in AGENTS.md.
- It cannot name its model or context window: ask again, and do not trust its claims about itself.

## 3. Give it the project before any task
1. Make sure these exist in the repo: AGENTS.md, docs/PRIMER.md, docs/DECISIONS.md, docs/PROGRESS.md, docs/prompts/.
2. Paste docs/prompts/_orientation.md. The agent must answer the eight questions before it touches anything. Check its answers against the answer key I gave you. If two or more are wrong, have it re-read docs/PRIMER.md and ask again.
3. Then, for each prompt, tell it: "Read docs/prompts/pN.md and do it." One prompt per fresh conversation.
4. For prompts 9, 10, 11 and 12, say which part: "Do only Part 9a."

## 4. Suggested agents
- builder: Nemotron 3 Ultra. Works inside the repo, one prompt or part at a time.
- qa: a smaller or free model from another vendor. Runs commands, returns tables, never edits.
- reviewer: a different model from the builder. Reads git diff, returns HIGH, MEDIUM, LOW.
Use agent-to-agent handoff only if it works reliably in your install; otherwise you can paste the handoff yourself. One agent doing all roles in labelled steps is acceptable for the UI prompts.

## 5. Working with Nemotron 3 Ultra
- It is a very large reasoning model with a 1M-token context and function calling, but no enforced JSON output. Our prompts do not need JSON mode.
- NVIDIA's own numbers put it around 70 on SWE-bench Verified in its harness. Treat that as vendor-reported and not comparable with other leaderboards. Plan for it to be strong on routine work and less reliable on subtle logic.
- Keep tasks small, keep acceptance as runnable commands, and make it quote real output. The Stockfish comparison, the known-answer tests and your own gate checks catch what the model gets wrong.
- Reasoning models can ramble. If answers get long, say: "Be concise. Show commands and results only."
- A long context is not an excuse to load the whole repo. Start a new conversation for each prompt and let docs/PROGRESS.md carry the history.

## 4b. Limits and fallback
When the free endpoint rate-limits you: commit what is finished, switch to another model, and tell it: "Continue from docs/PROGRESS.md and git diff. Re-run the tests before changing anything."

## 6. Safety
- Without opencode's permission file, you are the guardrail. Approve each command. Say no to installs, git push, deleting files, and any edit to docs/openapi.yaml you did not ask for.
- Commit after each passed gate so there is always something to roll back to.
- OpenBot's source is licensed PolyForm Noncommercial, so commercial use of the app itself needs a separate license. A student or hackathon project is normally fine, but check if the project goes commercial.
