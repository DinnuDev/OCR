@echo off
REM Celery Worker Startup Script for Windows
REM Runs a Celery worker for OCR task processing
REM
REM Prerequisites:
REM   - Redis running (redis://localhost:6379)
REM   - Python virtual environment activated
REM   - Dependencies installed: pip install -r requirements.txt

cd /d "%~dp0"

REM Set environment variables
set PYTHONUNBUFFERED=1
set REDIS_URL=redis://localhost:6379/0
set CELERY_BROKER_URL=redis://localhost:6379/0
set CELERY_RESULT_BACKEND=redis://localhost:6379/0

REM Check if Redis is available
python -c "import redis; r = redis.Redis.from_url('%REDIS_URL%'); r.ping()" >nul 2>&1
if errorlevel 1 (
    echo.
    echo ERROR: Redis not available at %REDIS_URL%
    echo Please start Redis first:
    echo   - Docker: docker run -d -p 6379:6379 redis:7-alpine
    echo   - WSL: wsl redis-server
    echo   - Direct: redis-server.exe
    echo.
    pause
    exit /b 1
)

echo.
echo Starting Celery Worker for OCR Tasks
echo ====================================
echo Broker: %CELERY_BROKER_URL%
echo Queue: ocr
echo Concurrency: 4
echo.
echo Press Ctrl+C to stop the worker
echo.

REM Run Celery worker
REM - Use eventlet for Windows compatibility
REM - Process 4 OCR tasks concurrently
REM - Log at INFO level
celery -A app.celery_app worker --pool=solo --loglevel=info --concurrency=1 -Q ocr

pause
