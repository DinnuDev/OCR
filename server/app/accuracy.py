"""
Extraction accuracy tracking and ML-based improvement system.

This module provides:
- Extraction result tracking with ground truth comparison
- Confidence scoring for each extraction method
- Field-level accuracy metrics
- Feedback collection from user corrections
- Training data generation for model improvement

Database Schema
---------------
extraction_history: Tracks every extraction attempt
    - extraction_id: UUID
    - document_id: Foreign key to document
    - document_type: Type of document
    - field_name: Name of the extracted field
    - extracted_value: What the system extracted
    - ground_truth: Correct value (from user correction)
    - confidence_score: ML confidence (0.0-1.0)
    - extraction_method: 'regex', 'ml_ner', 'alias', 'ensemble'
    - timestamp: When extracted
    - is_correct: Boolean (auto-calculated)

accuracy_metrics: Aggregated accuracy by document_type and field
    - metric_id: UUID
    - document_type: Type
    - field_name: Field name
    - total_extractions: Count
    - correct_extractions: Count
    - accuracy: Percentage
    - avg_confidence: Average confidence
    - last_updated: Timestamp
"""

from __future__ import annotations

import logging
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)
_ACCURACY_DB_READY = False
_ACCURACY_DB_LOCK = threading.Lock()


def get_db():
    """Get database connection with proper encryption handling."""
    from .database import get_db
    return get_db()


# Database initialization
def init_accuracy_db() -> None:
    """Initialize the accuracy tracking database tables."""
    with get_db() as conn:
        cursor = conn.cursor()
        
        # Extraction history table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS extraction_history (
                extraction_id TEXT PRIMARY KEY,
                document_id TEXT,
                document_type TEXT NOT NULL,
                field_name TEXT NOT NULL,
                extracted_value TEXT,
                ground_truth TEXT,
                confidence_score REAL,
                extraction_method TEXT,
                timestamp TEXT NOT NULL,
                is_correct INTEGER,
                raw_text_snippet TEXT,
                FOREIGN KEY (document_id) REFERENCES documents(id)
            )
        """)
    
        # Create indexes for faster queries
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_extraction_doctype 
            ON extraction_history(document_type, field_name)
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_extraction_timestamp 
            ON extraction_history(timestamp)
        """)

        # Accuracy metrics table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS accuracy_metrics (
                metric_id TEXT PRIMARY KEY,
                document_type TEXT NOT NULL,
                field_name TEXT NOT NULL,
                total_extractions INTEGER DEFAULT 0,
                correct_extractions INTEGER DEFAULT 0,
                accuracy REAL DEFAULT 0.0,
                avg_confidence REAL DEFAULT 0.0,
                last_updated TEXT NOT NULL,
                UNIQUE(document_type, field_name)
            )
        """)

        # Training data table for custom model training
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS training_data (
                training_id TEXT PRIMARY KEY,
                document_type TEXT NOT NULL,
                text_snippet TEXT NOT NULL,
                field_name TEXT NOT NULL,
                entity_start INTEGER NOT NULL,
                entity_end INTEGER NOT NULL,
                entity_label TEXT NOT NULL,
                entity_value TEXT NOT NULL,
                verified INTEGER DEFAULT 1,
                created_at TEXT NOT NULL
            )
        """)

        # Training sessions — tracks multi-document labeling + model training runs
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS training_sessions (
                session_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                status TEXT NOT NULL DEFAULT 'labeling',
                document_count INTEGER DEFAULT 0,
                labeled_count INTEGER DEFAULT 0,
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL,
                started_at TEXT,
                completed_at TEXT,
                error_message TEXT,
                metrics TEXT
            )
        """)

        # Training session documents — individual files uploaded into a session
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS training_documents (
                tdoc_id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL REFERENCES training_sessions(session_id),
                original_name TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                document_type TEXT,
                ocr_text TEXT,
                page_count INTEGER DEFAULT 1,
                form_elements TEXT,
                labels TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                uploaded_at TEXT NOT NULL
            )
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_training_docs_session
            ON training_documents(session_id)
        """)

    logger.info("Accuracy tracking database initialized")


def _ensure_accuracy_db_ready() -> None:
    """Initialize accuracy tables once per process before serving API requests."""
    global _ACCURACY_DB_READY
    if _ACCURACY_DB_READY:
        return
    with _ACCURACY_DB_LOCK:
        if _ACCURACY_DB_READY:
            return
        init_accuracy_db()
        _ACCURACY_DB_READY = True


def _fetchall_as_dicts(cursor) -> List[Dict[str, Any]]:
    """Convert sqlite cursor results into dictionaries keyed by column name."""
    rows = cursor.fetchall()
    cols = [desc[0] for desc in cursor.description or []]
    return [dict(zip(cols, row)) for row in rows]


# Tracking Functions
def track_extraction(
    document_id: str,
    document_type: str,
    field_name: str,
    extracted_value: Optional[str],
    confidence_score: float,
    extraction_method: str,
    raw_text_snippet: Optional[str] = None,
    ground_truth: Optional[str] = None,
) -> str:
    """
    Record an extraction attempt in the tracking database.
    
    Args:
        document_id: ID of the document being processed
        document_type: Type of document (e.g., 'invoice', 'receipt')
        field_name: Name of the field being extracted
        extracted_value: The value extracted by the system
        confidence_score: Confidence score (0.0-1.0)
        extraction_method: Method used ('regex', 'ml_ner', 'alias', 'ensemble')
        raw_text_snippet: Surrounding text context (for training)
        ground_truth: Correct value if known
    
    Returns:
        extraction_id: UUID of the created record
    """
    _ensure_accuracy_db_ready()
    extraction_id = str(uuid.uuid4())
    timestamp = datetime.now(timezone.utc).isoformat()
    
    # Calculate if extraction is correct
    is_correct = None
    if ground_truth is not None and extracted_value is not None:
        is_correct = 1 if _normalize_for_comparison(extracted_value) == _normalize_for_comparison(ground_truth) else 0
    
    try:
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                INSERT INTO extraction_history 
                (extraction_id, document_id, document_type, field_name, extracted_value, 
                 ground_truth, confidence_score, extraction_method, timestamp, is_correct, raw_text_snippet)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (extraction_id, document_id, document_type, field_name, extracted_value,
                  ground_truth, confidence_score, extraction_method, timestamp, is_correct, raw_text_snippet))
    except Exception as e:
        # Silently handle errors (e.g., foreign key constraint if document doesn't exist)
        # This allows testing and prevents ML extraction from failing
        logger.debug(f"Could not track extraction for {document_id}.{field_name}: {e}")
        pass
    
    return extraction_id


def record_user_correction(
    document_id: str,
    document_type: str,
    field_name: str,
    extracted_value: Optional[str],
    corrected_value: str,
    extraction_method: str = "unknown",
) -> None:
    """
    Record when a user corrects an extraction.
    
    This creates a feedback loop for ML improvement and updates accuracy metrics.
    
    Args:
        document_id: ID of the document
        document_type: Type of document
        field_name: Field that was corrected
        extracted_value: Original system extraction
        corrected_value: User's correction (ground truth)
        extraction_method: Method that was used
    """
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cursor = conn.cursor()
        
        # Find the most recent extraction for this document+field
        cursor.execute("""
            SELECT extraction_id FROM extraction_history
            WHERE document_id = ? AND field_name = ?
            ORDER BY timestamp DESC LIMIT 1
        """, (document_id, field_name))
        
        result = cursor.fetchone()
        
        if result:
            # Update existing record
            extraction_id = result[0]
            is_correct = 1 if _normalize_for_comparison(extracted_value) == _normalize_for_comparison(corrected_value) else 0
            
            cursor.execute("""
                UPDATE extraction_history
                SET ground_truth = ?, is_correct = ?
                WHERE extraction_id = ?
            """, (corrected_value, is_correct, extraction_id))
        else:
            # Create new record for this correction
            track_extraction(
                document_id=document_id,
                document_type=document_type,
                field_name=field_name,
                extracted_value=extracted_value,
                confidence_score=0.0,
                extraction_method=extraction_method,
                ground_truth=corrected_value,
            )
    
    # Update aggregated metrics
    update_accuracy_metrics(document_type, field_name)
    
    logger.info(f"Recorded user correction for {document_type}.{field_name}")


def update_accuracy_metrics(document_type: str, field_name: str) -> None:
    """
    Recalculate and update accuracy metrics for a specific document type and field.
    
    Args:
        document_type: Type of document
        field_name: Field name
    """
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cursor = conn.cursor()
        
        # Calculate metrics from extraction history
        cursor.execute("""
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct,
                AVG(confidence_score) as avg_conf
            FROM extraction_history
            WHERE document_type = ? AND field_name = ? AND is_correct IS NOT NULL
        """, (document_type, field_name))
        
        result = cursor.fetchone()
        total = result[0] or 0
        correct = result[1] or 0
        avg_confidence = result[2] or 0.0
        
        accuracy = (correct / total * 100.0) if total > 0 else 0.0
        
        # Insert or update metrics
        metric_id = str(uuid.uuid4())
        timestamp = datetime.now(timezone.utc).isoformat()
        
        cursor.execute("""
            INSERT INTO accuracy_metrics 
            (metric_id, document_type, field_name, total_extractions, correct_extractions, 
             accuracy, avg_confidence, last_updated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(document_type, field_name) DO UPDATE SET
                total_extractions = excluded.total_extractions,
                correct_extractions = excluded.correct_extractions,
                accuracy = excluded.accuracy,
                avg_confidence = excluded.avg_confidence,
                last_updated = excluded.last_updated
        """, (metric_id, document_type, field_name, total, correct, accuracy, avg_confidence, timestamp))
    
    logger.info(f"Updated metrics for {document_type}.{field_name}: {accuracy:.2f}% accuracy")


def get_accuracy_report(document_type: Optional[str] = None) -> List[Dict[str, Any]]:
    """
    Get accuracy report for all fields or a specific document type.
    
    Args:
        document_type: Optional filter by document type
    
    Returns:
        List of accuracy metrics dictionaries
    """
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cursor = conn.cursor()
        
        if document_type:
            cursor.execute("""
                SELECT * FROM accuracy_metrics
                WHERE document_type = ?
                ORDER BY accuracy DESC
            """, (document_type,))
        else:
            cursor.execute("""
                SELECT * FROM accuracy_metrics
                ORDER BY document_type, accuracy DESC
            """)
        
        results = _fetchall_as_dicts(cursor)
    
    return results


def get_low_accuracy_fields(threshold: float = 70.0) -> List[Dict[str, Any]]:
    """
    Get fields with accuracy below a threshold (candidates for ML improvement).
    
    Args:
        threshold: Accuracy percentage threshold (default 70%)
    
    Returns:
        List of field metrics below threshold
    """
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT * FROM accuracy_metrics
            WHERE accuracy < ? AND total_extractions >= 5
            ORDER BY accuracy ASC
        """, (threshold,))
        
        results = _fetchall_as_dicts(cursor)
    
    return results


def generate_training_data(document_type: Optional[str] = None, min_confidence: float = 0.8) -> List[Dict[str, Any]]:
    """
    Generate training data from high-confidence correct extractions.
    
    This data can be used to train custom spaCy NER models.
    
    Args:
        document_type: Optional filter by document type
        min_confidence: Minimum confidence score to include
    
    Returns:
        List of training examples in spaCy format
    """
    query = """
        SELECT document_type, field_name, raw_text_snippet, ground_truth, extraction_method
        FROM extraction_history
        WHERE is_correct = 1 
        AND confidence_score >= ?
        AND raw_text_snippet IS NOT NULL
        AND ground_truth IS NOT NULL
    """
    
    params: List[Any] = [min_confidence]
    if document_type:
        query += " AND document_type = ?"
        params.append(document_type)
    
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(query, params)
        results = _fetchall_as_dicts(cursor)
    
    training_examples = []
    for row in results:
        text = row['raw_text_snippet']
        value = row['ground_truth']
        
        # Find the position of the value in the text
        if value and value in text:
            start = text.find(value)
            end = start + len(value)
            
            training_examples.append({
                'text': text,
                'entities': [{
                    'start': start,
                    'end': end,
                    'label': row['field_name'].upper(),
                    'value': value
                }],
                'document_type': row['document_type'],
                'field_name': row['field_name']
            })
    
    return training_examples


# Utility functions
def _normalize_for_comparison(value: Optional[str]) -> str:
    """Normalize value for comparison (lowercase, strip whitespace)."""
    if value is None:
        return ""
    return value.strip().lower()


def calculate_confidence_weighted_accuracy(document_type: str, field_name: str) -> Dict[str, float]:
    """
    Calculate confidence-weighted accuracy for a field.
    
    High confidence wrong predictions are penalized more than low confidence ones.
    
    Args:
        document_type: Type of document
        field_name: Field name
    
    Returns:
        Dictionary with accuracy metrics
    """
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cursor = conn.cursor()
        
        cursor.execute("""
            SELECT is_correct, confidence_score
            FROM extraction_history
            WHERE document_type = ? AND field_name = ? AND is_correct IS NOT NULL
        """, (document_type, field_name))
        
        results = cursor.fetchall()
    
    if not results:
        return {'accuracy': 0.0, 'weighted_accuracy': 0.0, 'sample_count': 0}
    
    total_weight = 0.0
    correct_weight = 0.0
    correct_count = 0
    
    for is_correct, confidence in results:
        weight = confidence if confidence else 0.5
        total_weight += weight
        if is_correct:
            correct_weight += weight
            correct_count += 1
    
    simple_accuracy = (correct_count / len(results)) * 100.0
    weighted_accuracy = (correct_weight / total_weight) * 100.0 if total_weight > 0 else 0.0
    
    return {
        'accuracy': simple_accuracy,
        'weighted_accuracy': weighted_accuracy,
        'sample_count': len(results)
    }


# ── Training Session Functions ──────────────────────────────────────────────

def create_training_session(
    name: str,
    created_by: str,
    description: str = "",
) -> Dict[str, Any]:
    """Create a new training session and return its record."""
    _ensure_accuracy_db_ready()
    session_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        conn.cursor().execute(
            """INSERT INTO training_sessions
               (session_id, name, description, status, document_count, labeled_count,
                created_by, created_at)
               VALUES (?, ?, ?, 'labeling', 0, 0, ?, ?)""",
            (session_id, name, description, created_by, now),
        )
    return get_training_session(session_id)  # type: ignore[return-value]


def get_training_session(session_id: str) -> Optional[Dict[str, Any]]:
    """Return a single training session or None."""
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM training_sessions WHERE session_id = ?", (session_id,)
        )
        rows = _fetchall_as_dicts(cur)
    return rows[0] if rows else None


def list_training_sessions(created_by: Optional[str] = None) -> List[Dict[str, Any]]:
    """Return all sessions, optionally filtered by creator."""
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cur = conn.cursor()
        if created_by:
            cur.execute(
                "SELECT * FROM training_sessions WHERE created_by = ? ORDER BY created_at DESC",
                (created_by,),
            )
        else:
            cur.execute("SELECT * FROM training_sessions ORDER BY created_at DESC")
        return _fetchall_as_dicts(cur)


def add_training_document(
    session_id: str,
    original_name: str,
    mime_type: str,
    ocr_text: str,
    page_count: int,
    form_elements: Optional[List[Any]] = None,
) -> str:
    """Store an OCR'd document inside a training session. Returns tdoc_id."""
    _ensure_accuracy_db_ready()
    tdoc_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc).isoformat()
    import json as _json
    fe_json = _json.dumps(form_elements) if form_elements else "[]"
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute(
            """INSERT INTO training_documents
               (tdoc_id, session_id, original_name, mime_type, ocr_text,
                page_count, form_elements, status, uploaded_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)""",
            (tdoc_id, session_id, original_name, mime_type, ocr_text,
             page_count, fe_json, now),
        )
        cur.execute(
            """UPDATE training_sessions
               SET document_count = document_count + 1
               WHERE session_id = ?""",
            (session_id,),
        )
    return tdoc_id


def save_document_labels(
    tdoc_id: str,
    document_type: str,
    labels: Dict[str, Any],
) -> None:
    """
    Persist user-provided labels for a training document.

    labels format:
      {
        "fields": { "field_name": "value", ... },
        "checkboxes": [ { "element_id": "...", "checked": bool, "label": "..." }, ... ],
        "classifier_keywords": ["kw1", "kw2"]
      }

    Also writes entity spans into training_data for NER model training.
    """
    _ensure_accuracy_db_ready()
    import json as _json
    now = datetime.now(timezone.utc).isoformat()

    with get_db() as conn:
        cur = conn.cursor()

        # Get OCR text for span calculation
        cur.execute("SELECT ocr_text FROM training_documents WHERE tdoc_id = ?", (tdoc_id,))
        row = cur.fetchone()
        ocr_text = row[0] if row else ""

        # Update training_documents with labels + document_type
        cur.execute(
            """UPDATE training_documents
               SET labels = ?, document_type = ?, status = 'labeled'
               WHERE tdoc_id = ?""",
            (_json.dumps(labels), document_type, tdoc_id),
        )

        # Update labeled_count on session
        cur.execute(
            """UPDATE training_sessions
               SET labeled_count = (
                   SELECT COUNT(*) FROM training_documents
                   WHERE session_id = (
                       SELECT session_id FROM training_documents WHERE tdoc_id = ?
                   ) AND status = 'labeled'
               )
               WHERE session_id = (
                   SELECT session_id FROM training_documents WHERE tdoc_id = ?
               )""",
            (tdoc_id, tdoc_id),
        )

        # Write NER training_data entries for field labels
        for field_name, value in labels.get("fields", {}).items():
            if not value or not ocr_text:
                continue
            str_value = str(value)
            start = ocr_text.find(str_value)
            if start == -1:
                continue
            end = start + len(str_value)
            training_id = str(uuid.uuid4())
            snippet_start = max(0, start - 60)
            snippet_end = min(len(ocr_text), end + 60)
            snippet = ocr_text[snippet_start:snippet_end]
            # Recalculate span within snippet
            span_start = start - snippet_start
            span_end = end - snippet_start
            cur.execute(
                """INSERT OR IGNORE INTO training_data
                   (training_id, document_type, text_snippet, field_name,
                    entity_start, entity_end, entity_label, entity_value, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    training_id, document_type, snippet, field_name,
                    span_start, span_end, field_name.upper(), str_value, now,
                ),
            )


def get_training_documents(session_id: str) -> List[Dict[str, Any]]:
    """Return all documents in a training session."""
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM training_documents WHERE session_id = ? ORDER BY uploaded_at",
            (session_id,),
        )
        return _fetchall_as_dicts(cur)


def get_training_document(tdoc_id: str) -> Optional[Dict[str, Any]]:
    """Return a single training document or None."""
    _ensure_accuracy_db_ready()
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM training_documents WHERE tdoc_id = ?", (tdoc_id,)
        )
        rows = _fetchall_as_dicts(cur)
    return rows[0] if rows else None


def update_session_status(
    session_id: str,
    status: str,
    error_message: Optional[str] = None,
    metrics: Optional[Dict[str, Any]] = None,
) -> None:
    """Update training session status and optional metrics."""
    _ensure_accuracy_db_ready()
    import json as _json
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cur = conn.cursor()
        if status == "training":
            cur.execute(
                """UPDATE training_sessions SET status = ?, started_at = ?
                   WHERE session_id = ?""",
                (status, now, session_id),
            )
        elif status in ("completed", "failed"):
            cur.execute(
                """UPDATE training_sessions
                   SET status = ?, completed_at = ?, error_message = ?, metrics = ?
                   WHERE session_id = ?""",
                (
                    status, now, error_message,
                    _json.dumps(metrics) if metrics else None,
                    session_id,
                ),
            )
        else:
            cur.execute(
                "UPDATE training_sessions SET status = ? WHERE session_id = ?",
                (status, session_id),
            )

