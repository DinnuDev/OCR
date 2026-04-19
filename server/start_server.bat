@echo off
echo Starting OCR FastAPI Server...
echo =================================

REM Add Tesseract and Poppler to PATH
set PATH=%PATH%;C:\Program Files\Tesseract-OCR;C:\Program Files\poppler-25.12.0\Library\bin

REM Navigate to server directory
cd /d "%~dp0"

echo.
echo Server will start at: http://localhost:8000
echo API Documentation: http://localhost:8000/docs
echo Health Check: http://localhost:8000/health
echo.
echo Press Ctrl+C to stop the server
echo.

REM Use Python from venv relative to this bat file
set "VENV_PYTHON=%~dp0..\.venv\Scripts\python.exe"

if not exist "%VENV_PYTHON%" (
    echo [ERROR] Virtual environment not found at: %VENV_PYTHON%
    echo Please create it first: python -m venv .venv
    pause
    exit /b 1
)

REM Start server
"%VENV_PYTHON%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000

echo.
echo Server stopped. Exit code: %errorlevel%
pause
