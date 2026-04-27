<#
.SYNOPSIS
    Start the OCR background worker.

.DESCRIPTION
    Polls the encrypted SQLite database for queued OCR jobs and processes
    them with Tesseract — completely independently of the FastAPI web server.

.PARAMETER bg
    Run the worker in a detached background process (job) so the terminal
    is not blocked.  Use Stop-Job / Remove-Job to manage it later.

.PARAMETER interval
    Poll interval in seconds (default: 5).

.EXAMPLE
    .\start_worker.ps1
    .\start_worker.ps1 -bg
    .\start_worker.ps1 -bg -interval 10
#>
param(
    [switch]$bg,
    [int]$interval = 5
)

$ErrorActionPreference = "Stop"

# ── Paths ─────────────────────────────────────────────────────────────────────
$ROOT     = Split-Path -Parent $PSScriptRoot
$PYTHON   = Join-Path $ROOT ".venv\Scripts\python.exe"
$WORKER   = Join-Path $PSScriptRoot "worker.py"

if (-not (Test-Path $PYTHON)) {
    Write-Error "Python venv not found at: $PYTHON"
    exit 1
}
if (-not (Test-Path $WORKER)) {
    Write-Error "Worker script not found at: $WORKER"
    exit 1
}

# ── Tesseract & Poppler on PATH ───────────────────────────────────────────────
$tesseractDir = "C:\Program Files\Tesseract-OCR"
$popplerDir   = "C:\poppler\Library\bin"

foreach ($dir in @($tesseractDir, $popplerDir)) {
    if ((Test-Path $dir) -and ($env:PATH -notlike "*$dir*")) {
        $env:PATH = "$dir;$env:PATH"
    }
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
