
## OpenCode working rules
O1. Do not install or change system software or PATH. If a tool is missing, stop and report it. If make does not run on this machine, run the underlying npm, python or pytest command and say so.
O2. Stockfish: the binary comes from the STOCKFISH_PATH environment variable (host default: tools/stockfish, container: /usr/local/bin/stockfish). Never hardcode a path.
O3. Delegation: use the qa-runner subagent to run checks, the reviewer subagent before reporting, the contract-guard subagent whenever the API is touched, and the chess-verifier subagent for engine-derived results. Never report a test result you did not receive from qa-runner.
O4. Lanes: the frontend agent edits only frontend/ and shared docs; the backend agent edits only backend/, infra/, scripts/ and shared docs. docs/openapi.yaml changes always need the human to approve; record the reason in docs/CONTRACT_REQUESTS.md.
O5. Commits: never commit on your own and never push. The human runs /commit after the gate check. Commit messages read "Prompt N: summary".
O6. Memory across sessions: every session starts fresh, so docs/PROGRESS.md is the memory. After finishing a prompt, append 5 lines: prompt number, what works, known gaps, new decisions, date. Keep entries short.
O7. Read only the document sections a prompt names; do not load whole SRS or SDD files unless asked.
