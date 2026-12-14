# ChessMind website verification · 14 December 2026

[Open the running website](http://127.0.0.1:3107/) · [Training Room](http://127.0.0.1:3107/train) · [Player Insights](http://127.0.0.1:3107/insights)

This review covers the NEWUI worktree, branch `feat/new-frontend`. The server is running locally on port 3107 in development mode. It uses the project's default demo domains for the main website, with local Stockfish workers for training. The browser checks used isolated test data. Your personal reviews were not used for scoring tests.

## Changes since the previous handoff

| Area | What changed | What to try |
| --- | --- | --- |
| Move coach | Original move now selects the move from your recorded game, even after you play an alternative. Follow-ups use the selected move. After leaving the recorded line the button says Original attempt. | Try an alternative. Choose Original move, then What happens next? Compare the move name with the game. |
| Review selector | The selected review now stays in the URL on refresh. Review labels include the time to distinguish same-day analyses. | Select an older review and refresh. Confirm the same player, time and review are selected. |
| Puzzle count | The daily set respects the selected count, including 10 when enough puzzles are available. The daily goal is separate. | Choose 10 positions and check the session size against the number ready. |
| Session end | A late engine result can no longer add an attempt after you press End session. | End a session while the engine checks a move. Check the completed count again in a few seconds. |

The coach and review fixes were reproduced in failing tests before the changes. The last two changes came from code review. The ten-puzzle case and exact timing of an early exit still warrant manual checks.

Coverage relates to FR-01 to FR-04, FR-07 to FR-17 and NFR-10. These are checks of the listed flows, not formal certification of every requirement.

## Recommended walkthrough

1. In Player Insights choose a saved review. If the list is empty, complete a Stockfish review first. Open Train this review.
2. Start a critical decision. Enter an illegal move, then ask for three hints. The arrow should appear on the third hint. Retry should clear the arrow. Using hints still counts as assisted.
3. Play a different legal move and use the coach controls above. Try Beginner and Advanced. Advanced adds the engine line.
4. In opening recall, play a legal move outside your recorded line, then play the recorded continuation. Check the deviation and recall score. Recall measures memory of the game. Stockfish separately evaluates move quality.
5. Verify positions if needed, then try a daily puzzle. Review the solution and return to the dashboard. Assisted puzzles become due again after ten minutes. Independent attempts use longer intervals.
6. Reload and check the streak, completed activities and weekly comparison. Recent game trends use the latest two active weeks for the selected time format. One active week is enough to display a summary. A dash means no relevant moves. Endgame wins count games reaching the endgame, regardless of who was ahead.
7. In Games, play a variation and return to the PGN. In Puzzles try touch selection, promotion, previous moves and post-solve analysis. In Learning, open a recommendation and follow it to a puzzle.

## Checks and results

| Command or check | Result |
| --- | --- |
| `npm run lint` and `npx tsc --noEmit --incremental false` | Both exited 0 after the last test change |
| `npm test -- --reporter=dot --maxWorkers=4 --minWorkers=1` with Stockfish | 34 files, 706 tests passed in 609.54 seconds, including the depth-20 puzzle catalogue. This run started before the new coach regression test was added. |
| `npx vitest run --exclude "**/puzzles-d9.test.ts" --reporter=dot --maxWorkers=4 --minWorkers=1` after the fixes | 34 files, 706 tests passed. This overlaps the full run. |
| `npx playwright test --workers=1 --reporter=list` on port 3107 | 51 passed in 5.1 minutes. The suite started before the last edits. |
| `npx playwright test e2e/train.spec.ts --workers=1 --reporter=list` after expanding coverage | 1 passed in 19.7 seconds. Checks 390px width, review persistence, coach follow-ups, opening recall, hints, retries, local storage and puzzle cooldown. |
| `python -B -m pytest -q --tb=short --maxfail=12` | 324 passed, 11 warnings in 101.04 seconds using temporary PostgreSQL and the configured Stockfish binary |
| `npm run build` in an isolated source copy using the installed dependencies | Exit 0. The existing development server remained available. |
| `npx openapi-typescript ../docs/openapi.yaml` with temporary output | Generated file matched the tracked schema byte for byte |
| HTTP checks | Dashboard, Games, Insights, Puzzles, Train and Learning each returned 200 |
| `git diff --check` | Exit 0 |

Playwright covered authentication, uploads, game replay, evaluation, PGN variations, explanations, historical search, selected game insights, learning, puzzle solving, keyboard interactions, touch, promotion and accessibility checks on selected screens. The browser suite uses mock domains. It does not establish that every integration works against live services.

## Remaining limits

- The original test database rejected its configured login on port 5433. The first backend run produced 184 passes and 140 setup errors. A new disposable database using the same PostgreSQL image allowed the complete suite to run. The temporary instance was removed and the existing test container was returned to its original stopped state. No password was changed. The original test connection still needs attention before it can be reused.
- The development website is running with its existing demo configuration. The production API, worker and database stack were not started. External Chess.com and Lichess services were tested through adapters. Live availability and rate limits remain unverified.
- An NVIDIA key was detected in local configuration. No paid or live inference was requested. Tests covered provider failures, timeout, cooldown, caching and local fallback. A configured key alone does not establish that NVIDIA will accept a request.
- Training progress and coaching level stay in this browser. Clearing site data removes them. Screenshot analysis remains excluded. No commit or GitHub push was made.
