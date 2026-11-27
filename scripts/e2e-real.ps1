# ChessMind AI - Run E2E tests against real backend
# Equivalent to: make e2e-real
#
# Auth runs against the real FastAPI backend; every other domain stays mocked
# (NEXT_PUBLIC_MOCK_DOMAINS in .env.real). Next.js only reads frontend/.env*,
# so the NEXT_PUBLIC_* values must be propagated there before `npm run dev`
# starts (Playwright's webServer).
#
# Ports are configurable via environment variables:
#   FRONTEND_PORT (default 3000) - frontend dev server port
#   API_PORT (default 8000)      - API server port
#   E2E_SPEC (optional)          - one Playwright spec file path
#   E2E_REAL_DOMAIN (optional)   - unmock a domain for this run (puzzles seeds its catalog)
# If a port is already in use, the script exits with a clear error.

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$databaseName = if ($env:DB_NAME) { $env:DB_NAME } else { "chessmind" }
Write-Host "Database: $databaseName" -ForegroundColor Cyan
if ($databaseName -notmatch '(_scratch|_test)$') {
    Write-Host "ERROR: refusing to run migrations against '$databaseName'; DB_NAME must end in _scratch or _test." -ForegroundColor Red
    exit 1
}

# Preflight: verify the Docker engine is running before anything else, so a
# dead daemon fails fast here instead of at the first compose call.
$prevEap = $ErrorActionPreference
$dockerOk = $false
try {
    $ErrorActionPreference = "Continue"
    docker info *> $null
    $dockerOk = ($LASTEXITCODE -eq 0)
} catch {
    $dockerOk = $false
} finally {
    $ErrorActionPreference = $prevEap
}
if (-not $dockerOk) {
    Write-Host "ERROR: Docker engine is not running" -ForegroundColor Red
    Write-Host "Start Docker Desktop and wait for it to be ready, then retry." -ForegroundColor Yellow
    exit 1
}

# Read port configuration from environment with defaults
$frontendPort = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 3000 }
$apiPort = if ($env:API_PORT) { [int]$env:API_PORT } else { 8000 }

Write-Host "Running E2E tests against real backend..." -ForegroundColor Green
Write-Host "Frontend port: $frontendPort, API port: $apiPort" -ForegroundColor Cyan

# Check if ports are already in use before starting
function Test-PortBusy {
    param([int]$Port, [string]$Name)
    $conn = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue
    if ($conn -and $conn.State -eq 'Listen') {
        $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
        $procName = if ($proc) { $proc.ProcessName } else { "unknown (PID $($conn.OwningProcess))" }
        Write-Host "ERROR: $Name port $Port is already in use by $procName" -ForegroundColor Red
        return $true
    }
    return $false
}

$portBusy = $false
if (Test-PortBusy $frontendPort "Frontend") { $portBusy = $true }
if (Test-PortBusy $apiPort "API") { $portBusy = $true }
if ($portBusy) {
    Write-Host "Aborting: required ports are busy. Stop the conflicting process and retry." -ForegroundColor Red
    exit 1
}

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
$prevCorsOrigins = $env:CORS_ORIGINS
$prevDbName = $env:DB_NAME
$prevMockDomains = $env:NEXT_PUBLIC_MOCK_DOMAINS
$env:DEBUG = "false"
$env:SECRET_KEY = "$([guid]::NewGuid().ToString('N'))$([guid]::NewGuid().ToString('N'))"
$env:FRONTEND_PORT = $frontendPort
$env:API_PORT = $apiPort
$env:DB_NAME = $databaseName
$env:CORS_ORIGINS = @("http://localhost:$frontendPort", "http://127.0.0.1:$frontendPort") | ConvertTo-Json -Compress
$realDomain = $env:E2E_REAL_DOMAIN
if ($realDomain) {
    $mockDomainsLine = Get-Content (Join-Path $repo ".env.real") |
        Where-Object { $_ -match '^NEXT_PUBLIC_MOCK_DOMAINS=' } |
        Select-Object -First 1
    if (-not $mockDomainsLine) { throw ".env.real has no NEXT_PUBLIC_MOCK_DOMAINS setting" }
    $configuredDomains = $mockDomainsLine.Substring("NEXT_PUBLIC_MOCK_DOMAINS=".Length)
    $env:NEXT_PUBLIC_MOCK_DOMAINS = (($configuredDomains -split ',') |
        ForEach-Object { $_.Trim() } |
        Where-Object { $_ -and $_ -ne $realDomain }) -join ','
}
Copy-Item (Join-Path $repo ".env.real") (Join-Path $repo "frontend\.env.local") -Force

Push-Location $repo
try {
    docker compose -f infra/docker-compose.yml up -d postgres
    if ($LASTEXITCODE -ne 0) { throw "postgres start failed" }

    $postgresContainerId = docker compose -f infra/docker-compose.yml ps -q postgres
    if ($LASTEXITCODE -ne 0 -or -not $postgresContainerId) { throw "could not find postgres container" }
    Write-Host "Waiting for Postgres to become healthy..." -ForegroundColor Yellow
    $postgresDeadline = (Get-Date).AddSeconds(90)
    $postgresHealthy = $false
    while ((Get-Date) -lt $postgresDeadline) {
        $postgresHealth = docker inspect --format '{{.State.Health.Status}}' $postgresContainerId
        if ($LASTEXITCODE -ne 0) { throw "could not inspect postgres health" }
        if ($postgresHealth -eq "healthy") { $postgresHealthy = $true; break }
        if ($postgresHealth -eq "unhealthy") { throw "Postgres container is unhealthy" }
        Start-Sleep -Seconds 2
    }
    if (-not $postgresHealthy) { throw "Postgres did not become healthy within 90s" }

    Write-Host "Running database migrations..." -ForegroundColor Yellow
    docker compose -f infra/docker-compose.yml build api
    if ($LASTEXITCODE -ne 0) { throw "api image build failed" }
    docker compose -f infra/docker-compose.yml run --rm --no-deps api alembic upgrade head
    if ($LASTEXITCODE -ne 0) { throw "migrations failed" }

    if ($realDomain -eq "puzzles") {
        Write-Host "Building worker image for the Stockfish-verified puzzle seed..." -ForegroundColor Yellow
        docker compose -f infra/docker-compose.yml build worker
        if ($LASTEXITCODE -ne 0) { throw "worker image build failed" }
        docker compose -f infra/docker-compose.yml run --rm --no-deps worker python -m app.cli.seed_e2e_puzzles
        if ($LASTEXITCODE -ne 0) { throw "verified puzzle seed failed" }
    }

    # app/ is bind-mounted read-only and the API/worker run without reload, so
    # create them only after Alembic has completed and recreate to serve current code.
    docker compose -f infra/docker-compose.yml up -d --force-recreate api worker
    if ($LASTEXITCODE -ne 0) { throw "api/worker start failed" }

    Write-Host "Waiting for API to become healthy on port $apiPort..." -ForegroundColor Yellow
    $deadline = (Get-Date).AddSeconds(90)
    $healthy = $false
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:$apiPort/api/v1/health" -UseBasicParsing -TimeoutSec 3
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
        $playwrightArgs = @("--workers=2")
        if ($env:E2E_SPEC) { $playwrightArgs += $env:E2E_SPEC }
        npm run e2e -- @playwrightArgs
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
    if ($null -eq $prevCorsOrigins) { Remove-Item Env:CORS_ORIGINS -ErrorAction SilentlyContinue } else { $env:CORS_ORIGINS = $prevCorsOrigins }
    if ($null -eq $prevDbName) { Remove-Item Env:DB_NAME -ErrorAction SilentlyContinue } else { $env:DB_NAME = $prevDbName }
    if ($null -eq $prevMockDomains) { Remove-Item Env:NEXT_PUBLIC_MOCK_DOMAINS -ErrorAction SilentlyContinue } else { $env:NEXT_PUBLIC_MOCK_DOMAINS = $prevMockDomains }
}

if ($code -ne 0) { exit $code }
Write-Host "E2E tests complete." -ForegroundColor Green
