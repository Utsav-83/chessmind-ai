# Human gate checks (do these before /commit and before the next prompt)

An agent saying "tests pass" is not enough. These are the checks only you can do.

## Prompt 0
1. Run the dev server, open localhost:3000, confirm the navigation and the MOCK DATA banner.
2. Read docs/openapi.yaml once. An endpoint missing here is missing everywhere.
3. Open .redocly.yaml and confirm it does not switch off most rules.

## Prompt 1
1. Register, then upload one of your own PGNs and step through it with the arrow keys.
2. Try a PGN with a deliberately illegal move and a file with two games. Read the error messages.

## Prompt 2
1. Press Analyze on a game. Judge the layout, not the numbers (they are fake until Prompt 10).

## Prompt 3
1. Read the canned explanations. Do engine evidence and coaching read as clearly separate blocks?

## Prompt 4
1. Solve three puzzles on a phone-sized browser window. Try the text input and a hint.

## Prompt 5
1. Walk through the demonstration in Implementation Plan section 12 on the mocks. The frontend is now the specification the backend must satisfy.

## Prompt 6
1. On a clean clone: docker compose up -d, then open localhost:8000/api/v1/health.
2. Confirm the frontend still works fully on mocks.

## Prompt 7
1. Run the real stack, register and log in. The banner should no longer list auth.

## Prompt 8
1. Upload two of your own PGNs in the real stack. Compare the move count and one mid-game position with a chess site you trust.

## Prompt 9 (most important)
1. Pick 10 positions from your own games. Run the pinned Stockfish yourself in a terminal: position fen <FEN>, then go depth 12 (Threads 1, Hash 64).
2. Compare best move and score with the stored result. Any difference, or a flipped sign for Black, is a bug.
3. Run the CLI on one of your games and read the table.

## Prompt 10
1. Benchmark a real 40-move game on your hardware. Over 60 seconds means lower the default depth.
2. Open the report screen and confirm real numbers replaced the fake ones.

## Prompt 11
1. Run 20 real explanations through your chosen provider and read them with a chess player: correct, misleading or wrong. Any wrong move or number reaching the screen is a failure.
2. Take 20 real outputs, insert one error in each, run the validator. All must be rejected.

## Prompt 12
1. Re-verify 20 published puzzles yourself at depth 24. A second winning move means the puzzle is wrong.
2. Check the theme-detector FENs by eye, then solve puzzles built from your own games.

## Prompt 13
1. After 15 puzzles and 3 analyzed games, ask whether the top recommendation matches what you really get wrong.

## Prompt 14
1. Before anyone enables an online source, read its current terms yourself and fill in docs/SOURCES.md.

## Prompt 15
1. Read docs/TRACEABILITY.md first. Every GAP is a requirement the agent could not prove.
2. Follow the README on a fresh machine. Watch three players go from upload to a solved puzzle without help.
