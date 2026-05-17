@echo off
echo ========================================
echo OCR Engine - Running All Tests
echo ========================================
echo.

echo Installing dependencies...
echo.

echo Frontend dependencies...
cd client
call npm install --silent

echo.
echo Backend dependencies...
cd ..\server
pip install -r requirements.txt -q

echo.
echo ========================================
echo Running Frontend Tests
echo ========================================
echo.

cd ..\client
call npm test -- --run --reporter=verbose

set FRONTEND_EXIT=%ERRORLEVEL%

echo.
echo ========================================
echo Running Backend Tests
echo ========================================
echo.

cd ..\server
pytest -v --cov=app --cov-report=term-missing

set BACKEND_EXIT=%ERRORLEVEL%

echo.
echo ========================================
echo Test Summary
echo ========================================
echo.

if %FRONTEND_EXIT%==0 (
    echo Frontend tests: PASSED
) else (
    echo Frontend tests: FAILED
)

if %BACKEND_EXIT%==0 (
    echo Backend tests: PASSED
) else (
    echo Backend tests: FAILED
)

echo.
echo Coverage reports generated:
echo   Frontend: client\coverage\index.html
echo   Backend:  server\htmlcov\index.html
echo.

if %FRONTEND_EXIT%==0 if %BACKEND_EXIT%==0 (
    echo All tests passed!
    exit /b 0
) else (
    echo Some tests failed!
    exit /b 1
)
