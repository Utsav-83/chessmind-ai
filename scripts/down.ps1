# ChessMind AI - Stop all services
# Equivalent to: make down

Write-Host "Stopping ChessMind AI services..." -ForegroundColor Yellow
docker compose -f infra/docker-compose.yml down
Write-Host "Services stopped." -ForegroundColor Green