@echo off
:: =========================================================
:: OCR Application Unified Startup Script
:: Checks for Git updates, starts server, then client
:: =========================================================

color 0A
title OCR Application Launcher

echo.
echo =========================================================
echo           OCR Application Startup Script
echo =========================================================
echo.

:: Set paths
set "ROOT_DIR=%~dp0"
set "SERVER_DIR=%ROOT_DIR%server"
set "CLIENT_DIR=%ROOT_DIR%client"
set "VENV_PYTHON=%ROOT_DIR%.venv\Scripts\python.exe"

:: Add Tesseract and Poppler to PATH
set "PATH=%PATH%;C:\Program Files\Tesseract-OCR;C:\Program Files\poppler-25.12.0\Library\bin"

:: =========================================================
:: Step 1: Check Git Status (Quick Check)
:: =========================================================
echo [1/4] Checking Git repository status...
echo.

cd /d "%ROOT_DIR%"

:: Check if git is available
git --version >nul 2>&1
if errorlevel 1 (
    echo [INFO] Git not available, skipping update check
    echo.
    goto :skip_git
)

:: Check if this is a git repository
if not exist ".git" (
    echo [INFO] Not a git repository, skipping update check
    echo.
    goto :skip_git
)

:: Get current branch
for /f "tokens=*" %%i in ('git rev-parse --abbrev-ref HEAD 2^>nul') do set "CURRENT_BRANCH=%%i"
if "%CURRENT_BRANCH%"=="" (
    echo [INFO] Could not determine git branch
    echo.
    goto :skip_git
)

echo Current branch: %CURRENT_BRANCH%
echo.
echo [INFO] To check for updates manually, run: git fetch ^&^& git status
echo [INFO] To pull updates, run: git pull origin %CURRENT_BRANCH%
echo.

:skip_git

:: =========================================================
:: Step 2: Verify Prerequisites
:: =========================================================
echo [2/4] Verifying prerequisites...
echo.

:: Check Python
if not exist "%VENV_PYTHON%" (
    echo [ERROR] Python virtual environment not found!
    echo Please run: python -m venv .venv
    pause
    exit /b 1
)
echo [OK] Python virtual environment found

:: Check Node
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed!
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)
echo [OK] Node.js found

:: Check Tesseract
where tesseract >nul 2>&1
if errorlevel 1 (
    echo [WARNING] Tesseract not found in PATH
    if exist "C:\Program Files\Tesseract-OCR\tesseract.exe" (
        echo [OK] Tesseract found at default location
    ) else (
        echo [ERROR] Tesseract OCR is not installed!
        echo Please install from: https://github.com/UB-Mannheim/tesseract/wiki
        pause
        exit /b 1
    )
) else (
    echo [OK] Tesseract OCR found
)

:: Check Poppler
where pdftoppm >nul 2>&1
if errorlevel 1 (
    echo [WARNING] Poppler not found in PATH
    if exist "C:\Program Files\poppler-25.12.0\Library\bin\pdftoppm.exe" (
        echo [OK] Poppler found at default location
    ) else (
        echo [WARNING] Poppler may not be installed
        echo Install from: https://github.com/oschwartz10612/poppler-windows/releases
    )
) else (
    echo [OK] Poppler found
)

echo.

:: =========================================================
:: Step 3: Start Backend Server
:: =========================================================
echo [3/4] Starting backend server...
echo.

cd /d "%SERVER_DIR%"

echo Server will start at: http://localhost:8000
echo API Documentation: http://localhost:8000/docs
echo.

:: Start server in a new window
start "OCR Backend Server" cmd /k ""%VENV_PYTHON%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo Waiting for server to start...
timeout /t 5 /nobreak >nul

:: Check if server is running
for /L %%i in (1,1,10) do (
    curl -s http://localhost:8000/health >nul 2>&1
    if not errorlevel 1 (
        echo [OK] Backend server is running!
        goto :server_started
    )
    timeout /t 1 /nobreak >nul
)

echo [WARNING] Server may not have started properly
echo Check the server window for errors
echo.

:server_started
echo.

:: =========================================================
:: Step 4: Start Frontend Client
:: =========================================================
echo [4/4] Starting frontend client...
echo.

cd /d "%CLIENT_DIR%"

echo Client will start at: http://localhost:5173
echo.

:: Start client in a new window
start "OCR Frontend Client" cmd /k "npm run dev"

echo.
echo =========================================================
echo              Application Started Successfully!
echo =========================================================
echo.
echo Backend:  http://localhost:8000
echo Frontend: http://localhost:5173
echo API Docs: http://localhost:8000/docs
echo.
echo Press any key to open the application in your browser...
pause >nul

:: Open browser
start http://localhost:5173

echo.
echo To stop the application:
echo 1. Close the "OCR Backend Server" window
echo 2. Close the "OCR Frontend Client" window
echo.
echo Or press Ctrl+C in each window
echo.

pause
