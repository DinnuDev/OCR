<#
.SYNOPSIS
    Start the Celery OCR worker (PowerShell version for Windows).

.DESCRIPTION
    Starts a Celery worker that processes OCR tasks from the Redis queue.
    
    Prerequisites:
      - Redis running (redis://localhost:6379)
      - Python virtual environment activated
      - Dependencies installed: pip install -r requirements.txt

.PARAMETER Concurrency
    Number of concurrent OCR tasks to process (default: 4).
    Note: Windows with solo pool only supports 1.

.PARAMETER Pool
    Celery pool type: solo | prefork (default: solo for Windows compatibility)

.PARAMETER LogLevel
    Logging level: debug | info | warning | error (default: info)

.EXAMPLE
    .\start_worker.ps1
    .\start_worker.ps1 -Concurrency 2 -LogLevel debug
#>
param(
    [int]$Concurrency = 1,
    [string]$Pool = "solo",
    [string]$LogLevel = "info"
)

$ErrorActionPreference = "Stop"

# Set environment variables for Celery
$env:PYTHONUNBUFFERED = "1"
$env:REDIS_URL = "redis://localhost:6379/0"
$env:CELERY_BROKER_URL = "redis://localhost:6379/0"
$env:CELERY_RESULT_BACKEND = "redis://localhost:6379/0"

# Check if Redis is available
Write-Host "Checking Redis connection..." -ForegroundColor Cyan
try {
    python -c "import redis; r = redis.Redis.from_url('redis://localhost:6379/0'); r.ping()" 2>$null
    if ($LASTEXITCODE -ne 0) {
        throw "Redis ping failed"
    }
}
catch {
    Write-Host "ERROR: Redis not available at redis://localhost:6379/0" -ForegroundColor Red
    Write-Host ""
    Write-Host "Please start Redis first:" -ForegroundColor Yellow
    Write-Host "  - Docker: docker run -d -p 6379:6379 redis:7-alpine"
    Write-Host "  - WSL: wsl redis-server"
    Write-Host "  - Chocolatey: choco install redis"
    Write-Host ""
    exit 1
}

Write-Host ""
Write-Host "Starting Celery Worker for OCR Tasks" -ForegroundColor Green
Write-Host "====================================" -ForegroundColor Green
Write-Host "Broker: $env:CELERY_BROKER_URL" -ForegroundColor Cyan
Write-Host "Queue: ocr" -ForegroundColor Cyan
Write-Host "Concurrency: $Concurrency" -ForegroundColor Cyan
Write-Host "Pool: $Pool" -ForegroundColor Cyan
Write-Host "Log Level: $LogLevel" -ForegroundColor Cyan
Write-Host ""
Write-Host "Press Ctrl+C to stop the worker" -ForegroundColor Yellow
Write-Host ""

# Run Celery worker
celery -A app.celery_app worker `
    --pool=$Pool `
    --loglevel=$LogLevel `
    --concurrency=$Concurrency `
    -Q ocr

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Worker exited with code: $LASTEXITCODE" -ForegroundColor Red
    exit $LASTEXITCODE
}


# ── Environment variables ─────────────────────────────────────────────────────
$env:WORKER_POLL_INTERVAL = $interval

# ── Launch ────────────────────────────────────────────────────────────────────
if ($bg) {
    $job = Start-Job -ScriptBlock {
        param($python, $worker, $interval, $pathExtra)
        $env:PATH = "$pathExtra;$env:PATH"
        $env:WORKER_POLL_INTERVAL = $interval
        & $python $worker
    } -ArgumentList $PYTHON, $WORKER, $interval, "$tesseractDir;$popplerDir"

    Write-Host "[WORKER] Started background job ID: $($job.Id)  Name: $($job.Name)"
    Write-Host "         Use  Receive-Job $($job.Id)  to see output."
    Write-Host "         Use  Stop-Job $($job.Id) ; Remove-Job $($job.Id)  to stop."
} else {
    Write-Host "[WORKER] Starting in foreground (Ctrl+C to stop)..."
    & $PYTHON $WORKER
}
