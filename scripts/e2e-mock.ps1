# ChessMind AI - Run E2E tests against mock backend
# Equivalent to: make e2e-mock

Write-Host "Running E2E tests against mock backend..." -ForegroundColor Green
Set-Location frontend
npm run e2e
Set-Location ..
Write-Host "E2E tests complete." -ForegroundColor Green