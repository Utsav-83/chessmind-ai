# ChessMind AI

Frontend, API contract, and in-memory mock layer for ChessMind AI. The current phase does not include a live backend.

## Credits

Chess pieces: Cburnett (Colin M. L. Burnett), Wikimedia Commons, as distributed with lichess and react-chessboard.

## Run locally

Install frontend dependencies with `cd frontend && npm install`, then run `make dev` from the repository root. The Next.js app is served at `http://localhost:3000` and starts with every API domain mocked.

Set `NEXT_PUBLIC_MOCK_DOMAINS` to a comma-separated list of mocked domains. Domains omitted from the list pass through to `NEXT_PUBLIC_API_URL`. The mock banner shows the active mock domains.

## API and checks

Edit [docs/openapi.yaml](docs/openapi.yaml) first when changing the API, then run `make schema`. Run `make lint`, `make test`, and `make e2e` from the repository root.
