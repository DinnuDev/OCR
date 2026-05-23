"""
Celery app configuration for distributed OCR task processing.

This module sets up Celery with Redis as the message broker and result backend.
It enables:
  - Task queuing and distribution across multiple worker processes
  - Retry logic with exponential backoff
  - Task result persistence
  - Real-time monitoring via Flower
"""

import os
from celery import Celery

# Default Redis connection
REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL", REDIS_URL)
CELERY_RESULT_BACKEND = os.environ.get("CELERY_RESULT_BACKEND", REDIS_URL)

app = Celery(
    "ocr_engine",
    broker=CELERY_BROKER_URL,
    backend=CELERY_RESULT_BACKEND,
)

# Celery configuration
app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    
    # Task routing
    task_routes={
        "app.tasks.run_ocr_task": {"queue": "ocr"},
    },
    
    # Task defaults
    task_defaults={
        "max_retries": 3,
        "default_retry_delay": 60,  # Retry after 1 minute
    },
    
    # Worker settings
    worker_prefetch_multiplier=1,  # Process one task at a time
    worker_max_tasks_per_child=100,  # Recycle worker after 100 tasks (prevent memory leaks)

    # Graceful shutdown / crash safety
    # task_acks_late: acknowledge the task message only *after* it completes
    # successfully, not when the worker first receives it. Combined with
    # task_reject_on_worker_lost, this ensures an in-flight task is re-queued
    # (not silently dropped) if the worker dies (SIGKILL, OOM, pod eviction)
    # before it can finish.
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    
    # Result backend settings
    result_expires=3600,  # Results persist for 1 hour
    
    # Monitoring
    task_send_sent_signal=True,
)


# Optional: Configure task monitoring if CELERY_MONITOR is set
if os.environ.get("CELERY_MONITOR") == "1":
    app.conf.update(
        task_track_started=True,  # Send 'started' event when task begins
    )
