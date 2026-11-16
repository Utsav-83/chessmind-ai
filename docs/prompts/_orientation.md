Read, in this order: AGENTS.md, docs/PRIMER.md, docs/DECISIONS.md, docs/prompts/_workflow.md, and the last 15 lines of docs/PROGRESS.md. Do not edit or create any file and do not run anything except git log --oneline -10 and git status --short.

Then answer these eight questions in your own words, at most 100 words each:
1. Who decides which move is best, and who explains it? What stops the explainer from saying something false?
2. From whose point of view are evaluations stored, and where is the sign flipped?
3. How many engine calls does a 40-move game need, and why that number?
4. Why are the screens built first, and what stops the mocks from drifting away from the real backend?
5. What must be true before a domain is flipped from mock to real?
6. Why does the games table need user_color?
7. Name three actions you must never take without asking me.
8. Which prompt are we on according to docs/PROGRESS.md and git log, and what is the first command you would run?
Finally list up to three things in the project you are unsure about. Do not start any work.
