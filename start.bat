@echo off
:: =========================================================
:: OCR Application — Docker Launcher
:: No local Python, Tesseract, or Poppler required.
:: Only Docker Desktop must be installed and running.
::
:: Usage:
::   start.bat          — production mode  (http://localhost:3000)
::   start.bat dev      — development mode (http://localhost:5173, hot reload)
::   start.bat stop     — stop all containers
::   start.bat logs     — stream container logs
:: =========================================================

color 0A
title OCR Application Launcher

echo.
echo =========================================================
echo           OCR Application — Docker Launcher
echo =========================================================
echo.

set "ROOT_DIR=%~dp0"
set "MODE=%~1"

:: ── Verify Docker is available ─────────────────────────────────────────────
docker info >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Docker is not running or not installed.
    echo.
    echo Please install Docker Desktop from https://www.docker.com/products/docker-desktop
    echo and make sure it is running before launching this application.
    echo.
    pause
    exit /b 1
)
echo [OK] Docker is running

:: ── Handle sub-commands ────────────────────────────────────────────────────
if /i "%MODE%"=="stop" (
    echo Stopping containers...
    cd /d "%ROOT_DIR%"
    docker compose down
    echo [OK] Containers stopped.
    pause
    exit /b 0
)

if /i "%MODE%"=="logs" (
    cd /d "%ROOT_DIR%"
    docker compose logs -f
    exit /b 0
)

:: ── Launch ─────────────────────────────────────────────────────────────────
cd /d "%ROOT_DIR%"

if /i "%MODE%"=="dev" (
    echo [DEV] Starting in development mode with hot reload...
    echo.
    echo   Frontend : http://localhost:5173
    echo   Backend  : http://localhost:8000
    echo   API docs : http://localhost:8000/docs
    echo.
    docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
    goto :eof
)

:: Default: production mode
echo [INFO] Building and starting containers (first run may take a few minutes)...
echo.
docker compose up --build -d

if errorlevel 1 (
    echo [ERROR] Failed to start containers. Check the output above for details.
    pause
    exit /b 1
)

echo.
echo =========================================================
echo              Application Started Successfully!
echo =========================================================
echo.
echo   URL      : http://localhost:3000
echo   API docs : http://localhost:8000/docs  (not exposed in prod)
echo.
echo   To view logs : start.bat logs
echo   To stop      : start.bat stop
echo.

:: Wait briefly then open browser
timeout /t 3 /nobreak >nul
start http://localhost:3000

echo Press any key to exit this window (containers keep running in background).
pause >nul

