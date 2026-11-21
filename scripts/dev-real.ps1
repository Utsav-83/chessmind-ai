# ChessMind AI - Start with real backend (auth off the mocks)
# Equivalent to: make dev-real
#
# A root .env copy is never read: compose's project directory is infra/, so
# substitution values must come from the process environment (mirror .env.real).

Write-Host "Starting ChessMind AI with real backend..." -ForegroundColor Green
$env:DEBUG = "false"
$env:SECRET_KEY = "CHANGE_THIS_IN_PRODUCTION_MIN_32_CHARS"
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8000"
$env:NEXT_PUBLIC_MOCK_DOMAINS = "games,analysis,explanations,coach,puzzles,learning,historical"
# Scoped to frontend so compose also starts its dependencies (api -> postgres)
# without touching the unbuildable worker image.
docker compose -f infra/docker-compose.yml up -d --build frontend
if ($LASTEXITCODE -ne 0) { throw "docker compose up failed" }
Write-Host "Services started with real backend. API at http://localhost:8000, Frontend at http://localhost:3000" -ForegroundColor Green
