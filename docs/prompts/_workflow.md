# Workflow for every prompt (tool-neutral)

You may be one agent doing everything, or one of several agents. Roles:
- BUILDER: plans and writes code.
- QA: runs commands and reports their exact output. Never edits files.
- REVIEWER: reads the diff and reports findings as HIGH, MEDIUM or LOW with file and line. Never edits files.
- VERIFIER (engine work only): runs Stockfish directly over UCI at the same depth and compares with the project's results, position by position. Never edits files.

If you are the only agent, perform QA, REVIEW and VERIFY as separate steps with labelled headings, and in QA quote real command output only.

Steps, in order:
1. Contract check. Compare docs/openapi.yaml with what this prompt needs. If something is missing, stop and tell me. Do not edit the contract without my approval; log any approved change in docs/CONTRACT_REQUESTS.md.
2. Plan in at most 10 lines (files to create or change). Then build in small steps and run typecheck or the relevant tests after each step.
3. QA: run every acceptance command and report a table: command, result (PASS, FAIL, NOT RUN), decisive output line. A skipped test is not a pass.
4. REVIEW the full diff against docs/PRIMER.md section 6 and this prompt. Fix every HIGH and MEDIUM finding, then re-run QA.
5. Append a 5-line entry to docs/PROGRESS.md: prompt number, what works, known gaps, new decisions, date.
6. Report per AGENTS.md rule 11. Do not commit. Do not push.

Limits: stay inside the folder lane for this prompt; install nothing; do not weaken, delete or loosen a test to make it pass (if a test must change, say why in one line first); keep answers short and do not restate the prompt.
