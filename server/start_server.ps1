# OCR Server Startup Script
# Run this from the OCR\server directory

Write-Host "Starting OCR FastAPI Server..." -ForegroundColor Green
Write-Host "=================================" -ForegroundColor Green

# Ensure we're in the server directory
$serverDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -Path $serverDir

# Add Tesseract and Poppler to PATH for this session
$env:Path += ";C:\Program Files\Tesseract-OCR;C:\Program Files\poppler-25.12.0\Library\bin"

# Use the virtual environment Python
$pythonPath = "D:/OCR Engine/OCR/.venv/Scripts/python.exe"

Write-Host "`nServer will start at: http://localhost:8000" -ForegroundColor Cyan
Write-Host "API Documentation: http://localhost:8000/docs" -ForegroundColor Cyan
Write-Host "Health Check: http://localhost:8000/health" -ForegroundColor Cyan
Write-Host "`nPress Ctrl+C to stop the server`n" -ForegroundColor Yellow

# Start server from server directory with correct module path
& $pythonPath -m uvicorn app.main:app --host 0.0.0.0 --port 8000
