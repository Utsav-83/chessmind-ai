# ChessMind AI - Run database migrations
# Equivalent to: make migrate

Write-Host "Running database migrations..." -ForegroundColor Green
docker compose -f infra/docker-compose.yml run --rm api alembic upgrade head
Write-Host "Migrations complete." -ForegroundColor Green