@echo off
title OCR Engine - Local Dev

REM ── Paths ──────────────────────────────────────────────────────────────────
set "ROOT=%~dp0"
set "VENV_PYTHON=%ROOT%.venv\Scripts\python.exe"
set "CLIENT_DIR=%ROOT%client"

REM ── Sanity checks ──────────────────────────────────────────────────────────
if not exist "%VENV_PYTHON%" (
    echo [ERROR] Virtual environment not found at: %VENV_PYTHON%
    echo Run:  python -m venv .venv  ^&^&  .venv\Scripts\pip install -r server\requirements.txt
    pause
    exit /b 1
)

if not exist "%CLIENT_DIR%\node_modules" (
    echo [INFO] node_modules not found - installing client dependencies...
    pushd "%CLIENT_DIR%"
    call npm install
    popd
)

REM ── Add Tesseract / Poppler to PATH ────────────────────────────────────────
set "PATH=%PATH%;C:\Program Files\Tesseract-OCR;C:\Program Files\poppler-25.12.0\Library\bin"

REM ── Start FastAPI server in a new window ───────────────────────────────────
echo [INFO] Starting API server on http://localhost:8000 ...
start "OCR API Server" cmd /k "cd /d "%ROOT%server" && "%VENV_PYTHON%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

REM ── Start Vite dev server in a new window ──────────────────────────────────
echo [INFO] Starting Vite client on http://localhost:5173 ...
start "OCR Client" cmd /k "cd /d "%CLIENT_DIR%" && npm run dev"

echo.
echo Both services are starting in separate windows.
echo   API server : http://localhost:8000
echo   Client     : http://localhost:5173
echo   API docs   : http://localhost:8000/docs
echo.
echo Close those windows (or press Ctrl+C inside them) to stop each service.
pause
