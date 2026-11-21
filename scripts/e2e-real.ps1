# ChessMind AI - Run E2E tests against real backend
# Equivalent to: make e2e-real
#
# Auth runs against the real FastAPI backend; every other domain stays mocked
# (NEXT_PUBLIC_MOCK_DOMAINS in .env.real). Next.js only reads frontend/.env*,
# so the NEXT_PUBLIC_* values must be propagated there before `npm run dev`
# starts (Playwright's webServer).

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot

Write-Host "Running E2E tests against real backend..." -ForegroundColor Green

# Backend/compose variables come from the process environment: compose's
# project directory is infra/, so a root .env copy is never read (the old
# copy was a no-op). frontend/.env.local IS read by `npm run dev`.
# - DEBUG=false exercises the production path (docs off).
# - A random SECRET_KEY satisfies the lifespan fail-fast: it refuses to
#   serve with DEBUG=false while signing cookies with the repo default.
# - COOKIE_SECURE stays at its default (false): the e2e stack is plain
#   http on localhost, and a Secure cookie would never be sent back.
# Saved/restored so an in-session run cannot leak DEBUG=false into later
# compose commands in the same shell.
$prevDebug = $env:DEBUG
$prevSecret = $env:SECRET_KEY
$env:DEBUG = "false"
$env:SECRET_KEY = "$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))"
Copy-Item (Join-Path $repo ".env.real") (Join-Path $repo "frontend\.env.local") -Force

Push-Location $repo
try {
    # Only the services the E2E suite needs; the worker image pulls Stockfish
    # from GitHub at build time and is not used by these tests (its domains
    # stay mocked).
    docker compose -f infra/docker-compose.yml up -d postgres api
    if ($LASTEXITCODE -ne 0) { throw "docker compose up failed" }

    # app/ is bind-mounted read-only and uvicorn runs without --reload, so
    # recreate the api container to guarantee it serves the current code.
    docker compose -f infra/docker-compose.yml up -d --force-recreate api
    if ($LASTEXITCODE -ne 0) { throw "api recreate failed" }

    Write-Host "Running database migrations..." -ForegroundColor Yellow
    docker compose -f infra/docker-compose.yml run --rm api alembic upgrade head
    if ($LASTEXITCODE -ne 0) { throw "migrations failed" }

    Write-Host "Waiting for API to become healthy..." -ForegroundColor Yellow
    $deadline = (Get-Date).AddSeconds(90)
    $healthy = $false
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/v1/health" -UseBasicParsing -TimeoutSec 3
            if ($response.StatusCode -eq 200) { $healthy = $true; break }
        } catch {
            Start-Sleep -Seconds 3
        }
    }
    if (-not $healthy) { throw "API did not become healthy within 90s" }

    Push-Location frontend
    try {
        # --workers=2: Playwright's default (cores/2) contends with the Next
        # dev server's on-demand compiles on this machine, pushing first-load
        # assertions past their timeouts. Assertions themselves are unchanged.
        npm run e2e -- --workers=2
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
    }
} finally {
    Pop-Location
    # Remove the real-mode frontend env so `make e2e-mock` returns to full mocks
    Remove-Item (Join-Path $repo "frontend\.env.local") -ErrorAction SilentlyContinue
    if ($null -eq $prevDebug) { Remove-Item Env:DEBUG -ErrorAction SilentlyContinue } else { $env:DEBUG = $prevDebug }
    if ($null -eq $prevSecret) { Remove-Item Env:SECRET_KEY -ErrorAction SilentlyContinue } else { $env:SECRET_KEY = $prevSecret }
}

if ($code -ne 0) { exit $code }
Write-Host "E2E tests complete." -ForegroundColor Green
