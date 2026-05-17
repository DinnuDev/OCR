#!/bin/bash
# Celery Worker Startup Script for Unix/Linux/macOS
# Runs a Celery worker for OCR task processing
#
# Prerequisites:
#   - Redis running (redis://localhost:6379)
#   - Python virtual environment activated
#   - Dependencies installed: pip install -r requirements.txt
#
# Usage:
#   ./start_worker.sh                    # Default: 4 workers
#   ./start_worker.sh --concurrency 8    # 8 workers
#   ./start_worker.sh --loglevel debug   # Debug logging

set -e

# Parse arguments
CONCURRENCY=4
LOG_LEVEL="info"
POOL="prefork"

while [[ $# -gt 0 ]]; do
    case $1 in
        --concurrency)
            CONCURRENCY="$2"
            shift 2
            ;;
        --loglevel|--log-level)
            LOG_LEVEL="$2"
            shift 2
            ;;
        --pool)
            POOL="$2"
            shift 2
            ;;
        --help)
            echo "Celery Worker for OCR Task Processing"
            echo ""
            echo "Usage: $0 [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --concurrency N       Number of concurrent workers (default: 4)"
            echo "  --loglevel LEVEL      Logging level: debug|info|warning|error (default: info)"
            echo "  --pool TYPE           Pool type: prefork|solo (default: prefork)"
            echo "  --help                Show this help message"
            echo ""
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            echo "Use --help for usage information"
            exit 1
            ;;
    esac
done

# Set environment variables
export PYTHONUNBUFFERED=1
export REDIS_URL="redis://localhost:6379/0"
export CELERY_BROKER_URL="redis://localhost:6379/0"
export CELERY_RESULT_BACKEND="redis://localhost:6379/0"

# Check if Redis is available
echo "Checking Redis connection..."
if ! python3 -c "import redis; r = redis.Redis.from_url('$REDIS_URL'); r.ping()" 2>/dev/null; then
    echo ""
    echo "ERROR: Redis not available at $REDIS_URL"
    echo ""
    echo "Please start Redis first:"
    echo "  - Docker: docker run -d -p 6379:6379 redis:7-alpine"
    echo "  - Homebrew: brew start redis"
    echo "  - Manual: redis-server"
    echo ""
    exit 1
fi

echo ""
echo "Starting Celery Worker for OCR Tasks"
echo "===================================="
echo "Broker: $CELERY_BROKER_URL"
echo "Queue: ocr"
echo "Concurrency: $CONCURRENCY"
echo "Pool: $POOL"
echo "Log Level: $LOG_LEVEL"
echo ""
echo "Press Ctrl+C to stop the worker"
echo ""

# Run Celery worker
exec celery -A app.celery_app worker \
    --pool="$POOL" \
    --loglevel="$LOG_LEVEL" \
    --concurrency="$CONCURRENCY" \
    -Q ocr
