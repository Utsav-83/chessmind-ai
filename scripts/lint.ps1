# ChessMind AI - Run linters
# Equivalent to: make lint

Write-Host "Running backend linters..." -ForegroundColor Green
docker compose -f infra/docker-compose.yml run --rm api ruff check .
docker compose -f infra/docker-compose.yml run --rm api mypy app

Write-Host "Running frontend linter..." -ForegroundColor Green
Set-Location frontend
npm run lint
Set-Location ..

Write-Host "All linting complete." -ForegroundColor Green