@echo off
:: =========================================================
:: OCR Quick Start - No Git Checks
:: Use this for fast startup without update checking
:: =========================================================

title OCR Quick Start

echo.
echo =========================================================
echo              OCR Quick Start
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
:: Check Prerequisites
:: =========================================================
echo [1/2] Checking prerequisites...
echo.

if not exist "%VENV_PYTHON%" (
    echo [ERROR] Python virtual environment not found!
    pause
    exit /b 1
)
echo [OK] Virtual environment ready

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found!
    pause
    exit /b 1
)
echo [OK] Node.js ready

echo.

:: =========================================================
:: Start Backend
:: =========================================================
echo [2/2] Starting servers...
echo.

cd /d "%SERVER_DIR%"
echo Starting backend at http://localhost:8000
start "OCR Backend" cmd /k "cd /d "%SERVER_DIR%" && "%VENV_PYTHON%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

:: Wait for backend
echo Waiting for backend to start...
timeout /t 6 /nobreak >nul

:: =========================================================
:: Start Frontend
:: =========================================================
cd /d "%CLIENT_DIR%"
echo Starting frontend at http://localhost:5173
start "OCR Frontend" cmd /k "cd /d "%CLIENT_DIR%" && npm run dev"

:: Wait a bit
timeout /t 3 /nobreak >nul

echo.
echo =========================================================
echo              Servers Started!
echo =========================================================
echo.
echo Backend:  http://localhost:8000
echo Frontend: http://localhost:5173
echo.
echo Opening browser...
timeout /t 3 /nobreak >nul
start http://localhost:5173

echo.
echo To stop: Close the "OCR Backend" and "OCR Frontend" windows
echo.
pause
