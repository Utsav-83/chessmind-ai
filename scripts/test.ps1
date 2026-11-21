# ChessMind AI - Run all tests
# Equivalent to: make test

Write-Host "Running backend tests..." -ForegroundColor Green
docker compose -f infra/docker-compose.yml run --rm api pytest -v

Write-Host "Running frontend tests..." -ForegroundColor Green
Set-Location frontend
npm run test
Set-Location ..

Write-Host "All tests complete." -ForegroundColor Green