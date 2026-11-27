# Performance report

Date: 2026-11-27  
Status: **UNVERIFIED — no completed representative benchmark is recorded.**

## Machine and engine

| Item | Recorded value |
|---|---|
| Host OS | `Windows-10-10.0.26300-SP0` (Python `platform.platform()`) |
| CPU | AMD Ryzen 7 7435HS |
| Logical processors | 16 |
| Installed RAM | 15.8 GiB |
| Python | 3.11.9 |
| Engine | Stockfish 16.1 (`tools/windows/stockfish.exe`) |
| Intended benchmark settings | Depth 16, Threads 1, Hash 64 MiB, MultiPV 1 (engine defaults) |

The benchmark host facts above were read from Windows platform/registry/memory
APIs. The engine version was read from the local binary. They are machine
inventory, not performance results.

## NFR-01 measurement

| Metric | Result |
|---|---|
| Representative 40-move PGN fixture | Missing (`docs/fixtures/bench_game.pgn` not present) |
| Benchmark command | `STOCKFISH_PATH=<absolute tools/windows/stockfish.exe> python -u scripts/bench_analysis.py` |
| Wall time | Not measured — the attempted run produced no console output and was stopped after about 40 seconds |
| Positions / seconds per position | Not measured |
| Peak memory | Not measured |
| NFR-01 verdict (80 plies within 60 seconds) | **UNVERIFIED** |

`scripts/bench_analysis.py` falls back to a seeded random game when the
representative fixture is absent. A completed fallback run would be useful for
repeatability, but it would not prove performance on a representative game.
Its current memory number is Python `tracemalloc` heap usage; it does not
measure the Stockfish child process's resident memory.

## To complete this measurement

Add a licensed, representative 40-move PGN at `docs/fixtures/bench_game.pgn`,
run the command above at the configured depth, and record wall time, positions,
time per position, peak process memory, and the NFR-01 result here. Do not
replace missing measurements with estimates.
