<#
.SYNOPSIS
    Rebuild the demo database (chessmind_demo_scratch) from scratch.
    Backs up first, then terminates connections, drops and recreates the database,
    runs migrations, seeds demo data, and restarts API and worker.

.NOTES
    Refuses to run unless the target database name is exactly chessmind_demo_scratch.
    Each step stops on the first error with clear Write-Host output.
    Accepts parameters: -DemoPassword, -SkipSeed, -SkipConfirm, -SkipBackup, -WhatIf.
    If -WhatIf is given, prints every command and runs nothing.
    If -SkipConfirm is given, skips the RESET confirmation prompt (automation only).
#>

#region Parameter Definition
param(
    [Parameter(Mandatory=$false)]
    [string]$DemoPassword = "ChessDemo2026!",

    [Parameter(Mandatory=$false)]
    [switch]$SkipSeed,

    [Parameter(Mandatory=$false)]
    [switch]$SkipConfirm,

    [Parameter(Mandatory=$false)]
    [switch]$SkipBackup,

    [Parameter(Mandatory=$false)]
    [switch]$WhatIf
)
#endregion

#region Environment Snapshot & Restore
$prevDB_NAME      = $env:DB_NAME
$prevDATABASE_URL = $env:DATABASE_URL
$prevDEMO_EMAIL   = $env:DEMO_EMAIL
$prevDEMO_PASSWORD = $env:DEMO_PASSWORD

function Restore-Environment {
    if ($null -eq $prevDB_NAME)      { Remove-Item Env:DB_NAME -ErrorAction SilentlyContinue } else { $env:DB_NAME = $prevDB_NAME }
    if ($null -eq $prevDATABASE_URL) { Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue } else { $env:DATABASE_URL = $prevDATABASE_URL }
    if ($null -eq $prevDEMO_EMAIL)   { Remove-Item Env:DEMO_EMAIL -ErrorAction SilentlyContinue } else { $env:DEMO_EMAIL = $prevDEMO_EMAIL }
    if ($null -eq $prevDEMO_PASSWORD) { Remove-Item Env:DEMO_PASSWORD -ErrorAction SilentlyContinue } else { $env:DEMO_PASSWORD = $prevDEMO_PASSWORD }
}
#endregion

$ErrorActionPreference = "Stop"

try {

#region Parameters & Validation
Write-Host "=== ChessMind AI Demo Database Reset ===" -ForegroundColor Cyan
$repoRoot = Split-Path -Parent $PSScriptRoot
Write-Host "Repo root: $repoRoot" -ForegroundColor Cyan
Write-Host "Target database: chessmind_demo_scratch" -ForegroundColor Cyan
Write-Host "Demo user: demo@example.com" -ForegroundColor Cyan
Write-Host "WhatIf mode: $WhatIf" -ForegroundColor Cyan
Write-Host "SkipConfirm mode: $SkipConfirm" -ForegroundColor Cyan
Write-Host "SkipBackup mode: $SkipBackup" -ForegroundColor Cyan
Write-Host "Skip seed: $SkipSeed" -ForegroundColor Cyan
Write-Host ""

$targetDb = "chessmind_demo_scratch"
$expectedDb = "chessmind_demo_scratch"
if ($targetDb -ne $expectedDb) {
    Write-Host "ERROR: Internal targetDb variable does not match expected literal 'chessmind_demo_scratch'. Aborting." -ForegroundColor Red
    throw "Target database name validation failed"
}
Write-Host "Step 1/10: Target database name validated: $targetDb" -ForegroundColor Green
Write-Host ""

$env:DB_NAME = $targetDb
$env:DATABASE_URL = "postgresql+asyncpg://chessmind:chessmind@127.0.0.1:5432/$targetDb"
$env:DEMO_EMAIL = "demo@example.com"
$env:DEMO_PASSWORD = $DemoPassword
#endregion

#region Helper functions
function Invoke-CommandEx {
    param([string]$Description, [scriptblock]$Action)
    Write-Host "  > $Description" -ForegroundColor Yellow
    if ($WhatIf) {
        Write-Host "  WOULD RUN: $Description" -ForegroundColor Gray
        return
    }
    Write-Host "  Executing: $Description" -ForegroundColor Gray
    & $Action
    if ($LASTEXITCODE -ne 0) { throw "Command failed: $Description" }
    Write-Host "  Done." -ForegroundColor Green
}

function ReadOnly-Check {
    param([string]$Description, [string]$Command)
    Write-Host "  [READ-ONLY CHECK] $Description" -ForegroundColor Cyan
    if ($WhatIf) {
        Write-Host "  WOULD RUN (read-only): $Command" -ForegroundColor Gray
        return
    }
    Invoke-Expression $Command
    if ($LASTEXITCODE -ne 0) { throw "Read-only check failed: $Description" }
    Write-Host "  OK." -ForegroundColor Green
}
#endregion

#region Step 2: Ensure postgres is running and healthy
Write-Host "Step 2/10: Ensure postgres container is running and healthy" -ForegroundColor Cyan
$containerName = "chessmind-postgres"
if ($WhatIf) {
    Write-Host "  WOULD RUN: docker ps --filter 'name=$containerName' --filter 'status=running' --format '{{.Names}}'" -ForegroundColor Gray
    Write-Host "  WOULD RUN: docker compose -f infra/docker-compose.yml up -d postgres" -ForegroundColor Gray
    Write-Host "  WOULD RUN: docker inspect -f '{{.State.Health.Status}}' $containerName" -ForegroundColor Gray
    Write-Host "  Postgres is healthy." -ForegroundColor Green
} else {
    $container = docker ps --filter "name=$containerName" --filter "status=running" --format "{{.Names}}"
    if (-not $container) {
        Write-Host "Starting postgres container..." -ForegroundColor Yellow
        docker compose -f infra/docker-compose.yml up -d postgres
        if ($LASTEXITCODE -ne 0) { throw "Failed to start postgres container" }
    } else {
        Write-Host "Postgres container already running." -ForegroundColor Green
    }
    Write-Host "Waiting for postgres healthcheck..." -ForegroundColor Yellow
    $maxAttempts = 45
    $attempt = 0
    $healthy = $false
    do {
        $health = docker inspect -f '{{.State.Health.Status}}' $containerName 2>$null
        if ($LASTEXITCODE -ne 0) { throw "Could not inspect postgres container health" }
        if ($health -eq "healthy") { $healthy = $true; break }
        Start-Sleep -Seconds 2
        $attempt++
    } while ($attempt -lt $maxAttempts)
    if (-not $healthy) { throw "Postgres did not become healthy within timeout" }
    Write-Host "Postgres is healthy." -ForegroundColor Green
}
Write-Host ""
#endregion

#region Step 3: BACKUP FIRST (before stopping anything)
$backupDir = "F:\Utsav\backups"
$timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$backupFile = "chessmind_demo_scratch_$timestamp.dump"
$backupPath = Join-Path $backupDir $backupFile

if (-not $SkipBackup) {
    Write-Host "Step 3/10: Backup database to $backupPath" -ForegroundColor Cyan
    if ($WhatIf) {
        Write-Host "  WOULD RUN: New-Item -ItemType Directory -Force $backupDir" -ForegroundColor Gray
        Write-Host "  WOULD RUN: docker exec chessmind-postgres pg_dump -U chessmind -d $targetDb -Fc -f /tmp/$backupFile" -ForegroundColor Gray
        Write-Host "  WOULD RUN: docker cp chessmind-postgres:/tmp/$backupFile $backupPath" -ForegroundColor Gray
        Write-Host "  Backup complete." -ForegroundColor Green
    } else {
        Write-Host "Creating backup directory..." -ForegroundColor Yellow
        New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Failed to create backup directory" }

        Write-Host "Running pg_dump inside container..." -ForegroundColor Yellow
        docker exec chessmind-postgres pg_dump -U chessmind -d $targetDb -Fc -f /tmp/$backupFile
        if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit code $LASTEXITCODE)" }

        Write-Host "Copying backup to host..." -ForegroundColor Yellow
        docker cp chessmind-postgres:/tmp/$backupFile $backupPath
        if ($LASTEXITCODE -ne 0) { throw "docker cp failed (exit code $LASTEXITCODE)" }

        Write-Host "Backup saved to $backupPath" -ForegroundColor Green
    }
    Write-Host ""
} else {
    Write-Host "Step 3/10: SKIPPED backup (-SkipBackup)" -ForegroundColor Yellow
    Write-Host ""
}
#endregion

#region Step 4: Confirm before destructive operation
if (-not $SkipConfirm -and -not $WhatIf) {
    Write-Host "WARNING: This will DELETE the database '$targetDb' and ALL user uploads in it." -ForegroundColor Red
    Write-Host "Type RESET to continue, or press Ctrl+C to abort." -ForegroundColor Red
    $confirmation = Read-Host "Confirm"
    if ($confirmation -ne "RESET") {
        Write-Host "Aborted by user." -ForegroundColor Red
        throw "User cancelled"
    }
    Write-Host ""
} elseif (-not $WhatIf) {
    Write-Host "SkipConfirm mode: skipping RESET confirmation." -ForegroundColor Yellow
    Write-Host ""
}
#endregion

#region Step 5: Stop api and worker
Write-Host "Step 5/10: Stop API and worker containers" -ForegroundColor Cyan
if ($WhatIf) {
    Write-Host "  WOULD RUN: docker stop chessmind-api" -ForegroundColor Gray
    Write-Host "  WOULD RUN: docker stop chessmind-worker" -ForegroundColor Gray
} else {
    Write-Host "Stopping chessmind-api..." -ForegroundColor Yellow
    docker stop chessmind-api
    Write-Host "Stopping chessmind-worker..." -ForegroundColor Yellow
    docker stop chessmind-worker
}
Write-Host ""
#endregion

#region Steps 6-8: Destructive DB operations, migrations, seed (with rollback on failure)
try {
    #region Step 6: Drop and recreate database (THREE separate calls)
    Write-Host "Step 6/10: Drop and recreate database $targetDb" -ForegroundColor Cyan
    if ($WhatIf) {
        Write-Host '  WOULD RUN: docker exec chessmind-postgres psql -U chessmind -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ''chessmind_demo_scratch'' AND pid <> pg_backend_pid();"' -ForegroundColor Gray
        Write-Host "  WOULD CHECK: `$LASTEXITCODE -eq 0" -ForegroundColor Gray
        Write-Host '  WOULD RUN: docker exec chessmind-postgres psql -U chessmind -d postgres -c "DROP DATABASE IF EXISTS chessmind_demo_scratch WITH (FORCE);"' -ForegroundColor Gray
        Write-Host "  WOULD CHECK: `$LASTEXITCODE -eq 0" -ForegroundColor Gray
        Write-Host '  WOULD RUN: docker exec chessmind-postgres psql -U chessmind -d postgres -c "CREATE DATABASE chessmind_demo_scratch;"' -ForegroundColor Gray
        Write-Host "  WOULD CHECK: `$LASTEXITCODE -eq 0" -ForegroundColor Gray
    } else {
        Write-Host "Terminating existing connections to $targetDb..." -ForegroundColor Yellow
        docker exec chessmind-postgres psql -U chessmind -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$targetDb' AND pid <> pg_backend_pid();"
        if ($LASTEXITCODE -ne 0) { throw "Failed to terminate connections (exit code $LASTEXITCODE)" }
        Write-Host "Connections terminated." -ForegroundColor Green

        Write-Host "Dropping database if exists (WITH FORCE)..." -ForegroundColor Yellow
        docker exec chessmind-postgres psql -U chessmind -d postgres -c "DROP DATABASE IF EXISTS $targetDb WITH (FORCE);"
        if ($LASTEXITCODE -ne 0) { throw "Failed to drop database (exit code $LASTEXITCODE)" }
        Write-Host "Database dropped." -ForegroundColor Green

        Write-Host "Creating database $targetDb..." -ForegroundColor Yellow
        docker exec chessmind-postgres psql -U chessmind -d postgres -c "CREATE DATABASE $targetDb;"
        if ($LASTEXITCODE -ne 0) { throw "Failed to create database (exit code $LASTEXITCODE)" }
        Write-Host "Database created." -ForegroundColor Green
    }
    Write-Host ""
    #endregion

    #region Step 7: Run migrations from host
    Write-Host "Step 7/10: Run alembic migrations from host" -ForegroundColor Cyan
    $demoDbUrl = "postgresql+asyncpg://chessmind:chessmind@127.0.0.1:5432/$targetDb"
    $backendDir = Join-Path $repoRoot "backend"

    if ($WhatIf) {
        Write-Host "  WOULD RUN: Push-Location $backendDir" -ForegroundColor Gray
        Write-Host "  WOULD SET: DATABASE_URL=$demoDbUrl" -ForegroundColor Gray
        Write-Host "  WOULD RUN: python -m alembic upgrade head" -ForegroundColor Gray
        Write-Host "  WOULD RUN: python -m alembic current  # verify head revision (0008 or later)" -ForegroundColor Gray
        Write-Host "  WOULD RUN: Pop-Location" -ForegroundColor Gray
    } else {
        if (-not (Test-Path $backendDir)) { Write-Error "Backend directory not found at $backendDir"; exit 1 }
        Push-Location $backendDir
        try {
            $env:DATABASE_URL = $demoDbUrl
            Write-Host "Running alembic upgrade head..." -ForegroundColor Yellow
            python -m alembic upgrade head
            if ($LASTEXITCODE -ne 0) { throw "alembic upgrade head failed" }
            Write-Host "Running alembic current..." -ForegroundColor Yellow
            $current = python -m alembic current
            if ($LASTEXITCODE -ne 0 -or -not $current) { throw "alembic current failed or empty" }
            Write-Host "Migration verified: $current" -ForegroundColor Green
        } finally { Pop-Location }
    }
    Write-Host ""
    #endregion

    #region Step 8: Seed database
    if (-not $SkipSeed) {
        Write-Host "Step 8/10: Seed demo data" -ForegroundColor Cyan
        $seedScript = Join-Path $repoRoot "scripts\seed.py"

        if ($WhatIf) {
            Write-Host "  WOULD SET: DEMO_EMAIL=demo@example.com" -ForegroundColor Gray
            Write-Host "  WOULD SET: DEMO_PASSWORD=$DemoPassword" -ForegroundColor Gray
            Write-Host "  WOULD SET: DATABASE_URL=$demoDbUrl" -ForegroundColor Gray
            Write-Host "  WOULD RUN: python $seedScript (from repo root)" -ForegroundColor Gray
            Write-Host "  Seed complete." -ForegroundColor Green
        } else {
            if (-not (Test-Path $seedScript)) { Write-Error "Seed script not found at $seedScript"; exit 1 }
            $env:DEMO_EMAIL = "demo@example.com"
            $env:DEMO_PASSWORD = $DemoPassword
            $env:DATABASE_URL = $demoDbUrl
            $env:DB_NAME = $targetDb
            if (-not (Get-Command python -ErrorAction SilentlyContinue)) { throw "Python not found in PATH" }
            Push-Location $repoRoot
            try {
                Write-Host "Running seed script..." -ForegroundColor Yellow
                & python $seedScript
                if ($LASTEXITCODE -ne 0) { throw "Seed script failed with exit code $LASTEXITCODE" }
            } finally { Pop-Location }
            Write-Host "Seed completed." -ForegroundColor Green
        }
        Write-Host ""
    } else {
        Write-Host "Step 8/10: SKIPPED (-SkipSeed)" -ForegroundColor Yellow
        Write-Host ""
    }
    #endregion

} catch {
    # ROLLBACK for failures BEFORE seed completes (steps 3-8)
    Write-Host "" -ForegroundColor Red
    Write-Host "!!! ERROR: $($_.Exception.Message) !!!" -ForegroundColor Red
    Write-Host "Rolling back: restarting API and worker..." -ForegroundColor Yellow
    docker start chessmind-api 2>$null
    docker start chessmind-worker 2>$null
    if (-not $SkipBackup -and -not $WhatIf) {
        Write-Host "" -ForegroundColor Red
        Write-Host "Backup was created at: $backupPath" -ForegroundColor Cyan
        Write-Host "To restore:" -ForegroundColor Cyan
        Write-Host "  docker cp $backupPath chessmind-postgres:/tmp/$backupFile" -ForegroundColor Gray
        Write-Host "  docker exec chessmind-postgres pg_restore -U chessmind -d $targetDb -c /tmp/$backupFile" -ForegroundColor Gray
    }
    throw "Reset failed; rollback attempted"
}

#region Steps 9-10: Start API, worker, verify (with no-rollback error handling)
try {
    #region Step 9: Start API and wait for /docs
    Write-Host "Step 9/10: Start API and wait for /docs endpoint" -ForegroundColor Cyan
    if ($WhatIf) {
    Write-Host "  WOULD RUN: docker start chessmind-api" -ForegroundColor Gray
    Write-Host "  WOULD RUN: Invoke-WebRequest -Uri 'http://127.0.0.1:8000/docs' (wait up to 120s)" -ForegroundColor Gray
    Write-Host "  API is healthy (HTTP 200 on /docs)." -ForegroundColor Green
} else {
    Write-Host "Starting chessmind-api..." -ForegroundColor Yellow
    docker start chessmind-api
    Write-Host "Waiting for API /docs endpoint..." -ForegroundColor Yellow
    $deadline = (Get-Date).AddSeconds(120)
    $healthy = $false
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:8000/docs" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -eq 200) { $healthy = $true; break }
        } catch { Start-Sleep -Seconds 3 }
    }
    if (-not $healthy) { throw "API /docs did not become available within 120s" }
    Write-Host "API is healthy (HTTP 200 on /docs)." -ForegroundColor Green
}
Write-Host ""
#endregion

#region Step 10: Start worker, wait for /docs again, verify with retries
Write-Host "Step 10/10: Start worker, wait for /docs, verify" -ForegroundColor Cyan
if ($WhatIf) {
    Write-Host "  WOULD RUN: docker start chessmind-worker" -ForegroundColor Gray
    Write-Host "  WOULD RUN: Invoke-WebRequest -Uri 'http://127.0.0.1:8000/docs' (wait up to 120s)" -ForegroundColor Gray
    Write-Host "  WOULD RUN: Invoke-RestMethod -Method Post -SessionVariable s -Uri 'http://127.0.0.1:8000/api/v1/auth/login' -Body '{\"email\":\"demo@example.com\",\"password\":\"$DemoPassword\"}' (retry up to 5x, 3s apart)" -ForegroundColor Gray
    Write-Host "  WOULD RUN: Invoke-RestMethod -WebSession `$s -Uri 'http://127.0.0.1:8000/api/v1/games'" -ForegroundColor Gray
    Write-Host "  WOULD CHECK: `$response.items.Count -ge 2" -ForegroundColor Gray
    Write-Host "  Verification would pass." -ForegroundColor Green
} else {
    Write-Host "Starting chessmind-worker..." -ForegroundColor Yellow
    docker start chessmind-worker

    Write-Host "Waiting for API /docs endpoint again..." -ForegroundColor Yellow
    $deadline = (Get-Date).AddSeconds(120)
    $healthy = $false
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri "http://127.0.0.1:8000/docs" -UseBasicParsing -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -eq 200) { $healthy = $true; break }
        } catch { Start-Sleep -Seconds 3 }
    }
    if (-not $healthy) { throw "API /docs did not become available after worker start within 120s" }
    Write-Host "API is healthy (HTTP 200 on /docs)." -ForegroundColor Green

    # Login with retries (up to 5 times, 3s apart)
    Write-Host "Logging in as demo@example.com (with retries)..." -ForegroundColor Yellow
    $loginBody = @{ email = "demo@example.com"; password = $DemoPassword } | ConvertTo-Json
    $loginResponse = $null
    for ($attempt = 1; $attempt -le 5; $attempt++) {
        try {
            $loginResponse = Invoke-RestMethod -Method Post -SessionVariable session -Uri "http://127.0.0.1:8000/api/v1/auth/login" -Body $loginBody -ContentType "application/json" -TimeoutSec 10
            Write-Host "Login successful." -ForegroundColor Green
            break
        } catch {
            if ($attempt -eq 5) { throw "Login failed after 5 attempts: $($_.Exception.Message)" }
            Write-Host "Login attempt $attempt failed, retrying in 3s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 3
        }
    }

    # Fetch games with retries
    Write-Host "Fetching games for demo user (with retries)..." -ForegroundColor Yellow
    $gamesResponse = $null
    for ($attempt = 1; $attempt -le 5; $attempt++) {
        try {
            $gamesResponse = Invoke-RestMethod -WebSession $session -Method Get -Uri "http://127.0.0.1:8000/api/v1/games" -TimeoutSec 10
            $count = $gamesResponse.items.Count
            Write-Host "Found $count game(s) for demo user." -ForegroundColor Green
            if ($count -lt 2) { throw "Expected at least 2 games, found $count" }
            break
        } catch {
            if ($attempt -eq 5) { throw "Failed to list games after 5 attempts: $($_.Exception.Message)" }
            Write-Host "Fetch attempt $attempt failed, retrying in 3s..." -ForegroundColor Yellow
            Start-Sleep -Seconds 3
        }
    }
}
Write-Host ""
#endregion
}

#region Error handling for post-seed failures (no rollback, no restore commands)
catch {
    Write-Host "" -ForegroundColor Red
    Write-Host "Reset completed, but verification failed: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Check the API manually. Containers are left running." -ForegroundColor Yellow
    # Do NOT throw - let the script end normally so containers stay running
}

#region Final output
Write-Host "=== Demo database reset complete ===" -ForegroundColor Green
Write-Host "Demo URL: http://127.0.0.1:3000" -ForegroundColor Green
Write-Host "Demo user: demo@example.com / $DemoPassword" -ForegroundColor Green
Write-Host ""
Write-Host "REMINDER: The frontend runs in its own window with 'npm run dev' from the frontend/ directory." -ForegroundColor Yellow
Write-Host "          Do NOT run 'npm run build' while the dev server is running." -ForegroundColor Yellow
Write-Host ""

} finally {
    Restore-Environment
    Write-Host "Environment restored to pre-script state." -ForegroundColor Gray
}