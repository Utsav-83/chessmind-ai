# ChessMind AI - Start all services
# Equivalent to: make up
#
# Build the frontend first: NEXT_PUBLIC_* are inlined at build time, so an
# image built for one mock-domain config would otherwise keep serving stale
# values after the env changes.

Write-Host "Starting ChessMind AI services..." -ForegroundColor Green
docker compose -f infra/docker-compose.yml build frontend
if ($LASTEXITCODE -ne 0) { throw "frontend build failed" }
docker compose -f infra/docker-compose.yml up -d
if ($LASTEXITCODE -ne 0) { throw "docker compose up failed" }
Write-Host "Services started. API at http://localhost:8000, Frontend at http://localhost:3000" -ForegroundColor Green
