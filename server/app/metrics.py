"""
Central Prometheus metrics registry for the OCR Engine.

Exposes three domain-specific metrics beyond the default HTTP metrics
provided by prometheus-fastapi-instrumentator:

  ocr_job_duration_seconds    - histogram of OCR task wall-clock time
  extraction_confidence_score - histogram of post-processing confidence
  workflow_execution_total    - counter of workflow executions by outcome

When prometheus_client is not installed, stub objects are returned so the
rest of the application continues to work without Prometheus.
"""

try:
    from prometheus_client import Counter, Histogram

    # ── OCR task duration ─────────────────────────────────────────────────────
    ocr_job_duration_seconds = Histogram(
        "ocr_job_duration_seconds",
        "Wall-clock duration of a single OCR task in seconds",
        labelnames=["status"],
        buckets=[0.5, 1, 2, 5, 10, 30, 60, 120, 300],
    )

    # ── Field-extraction confidence score ─────────────────────────────────────
    extraction_confidence_score = Histogram(
        "extraction_confidence_score",
        "Average extraction confidence score per document (0–1)",
        labelnames=["document_type"],
        buckets=[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0],
    )

    # ── Workflow execution counter ─────────────────────────────────────────────
    workflow_execution_total = Counter(
        "workflow_execution_total",
        "Total number of workflow executions by workflow name and status",
        labelnames=["workflow_name", "status"],
    )

except ImportError:
    # prometheus_client is not installed — provide no-op stubs so the rest of
    # the application continues to work without Prometheus support.

    class _NoOpLabels:
        def observe(self, value):
            pass

        def inc(self, amount=1):
            pass

    class _NoOpMetric:
        def labels(self, **kwargs):
            return _NoOpLabels()

    ocr_job_duration_seconds    = _NoOpMetric()  # type: ignore[assignment]
    extraction_confidence_score = _NoOpMetric()  # type: ignore[assignment]
    workflow_execution_total    = _NoOpMetric()  # type: ignore[assignment]

