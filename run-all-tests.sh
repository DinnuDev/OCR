#!/bin/bash

echo "========================================"
echo "OCR Engine - Running All Tests"
echo "========================================"

echo ""
echo "📦 Installing dependencies..."
echo ""

echo "Frontend dependencies..."
cd client
npm install --silent

echo ""
echo "Backend dependencies..."
cd ../server
pip install -r requirements.txt -q

echo ""
echo "========================================"
echo "🧪 Running Frontend Tests"
echo "========================================"
echo ""

cd ../client
npm test -- --run --reporter=verbose

FRONTEND_EXIT=$?

echo ""
echo "========================================"
echo "🧪 Running Backend Tests"
echo "========================================"
echo ""

cd ../server
pytest -v --cov=app --cov-report=term-missing

BACKEND_EXIT=$?

echo ""
echo "========================================"
echo "📊 Test Summary"
echo "========================================"
echo ""

if [ $FRONTEND_EXIT -eq 0 ]; then
    echo "✅ Frontend tests: PASSED"
else
    echo "❌ Frontend tests: FAILED"
fi

if [ $BACKEND_EXIT -eq 0 ]; then
    echo "✅ Backend tests: PASSED"
else
    echo "❌ Backend tests: FAILED"
fi

echo ""
echo "Coverage reports generated:"
echo "  Frontend: client/coverage/index.html"
echo "  Backend:  server/htmlcov/index.html"
echo ""

if [ $FRONTEND_EXIT -eq 0 ] && [ $BACKEND_EXIT -eq 0 ]; then
    echo "✅ All tests passed!"
    exit 0
else
    echo "❌ Some tests failed!"
    exit 1
fi
