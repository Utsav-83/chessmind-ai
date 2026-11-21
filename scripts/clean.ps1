# ChessMind AI - Clean up containers and volumes
# Equivalent to: make clean

Write-Host "Cleaning up ChessMind AI..." -ForegroundColor Yellow
docker compose -f infra/docker-compose.yml down -v --remove-orphans
docker system prune -f
Write-Host "Cleanup complete." -ForegroundColor Green