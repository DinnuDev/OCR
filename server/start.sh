#!/bin/sh
# Container entrypoint: migrate, optionally start an embedded OCR worker, serve the API.
#
#   PORT          port uvicorn binds to (Render injects this; defaults to 8000)
#   EMBED_WORKER  "1" runs a Celery worker in this same container. Use it where a
#                 separate worker service isn't available (e.g. Render free tier).
#                 docker-compose leaves it unset and runs its own celery_worker.
#   WORKER_CONCURRENCY  embedded worker processes (default 1; keep low on 512 MB)
#   WORKER_MAX_TASKS_PER_CHILD  recycle the worker process after N jobs to hand
#                 memory back (default 100; use 1 on 512 MB instances)
set -e

alembic upgrade head

if [ "${EMBED_WORKER:-0}" = "1" ]; then
    echo "[start] Starting embedded Celery worker (queue: ocr)"
    celery -A app.celery_app worker --loglevel=info \
        --concurrency="${WORKER_CONCURRENCY:-1}" \
        --max-tasks-per-child="${WORKER_MAX_TASKS_PER_CHILD:-100}" -Q ocr &
fi

exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
    --proxy-headers --forwarded-allow-ips='*'
