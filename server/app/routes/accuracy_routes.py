"""
Accuracy tracking and feedback collection API routes.

Endpoints:
-----------
POST /api/accuracy/feedback
    Submit user corrections for extracted fields

GET /api/accuracy/report
GET /api/accuracy/report/{document_type}
    Get accuracy metrics

GET /api/accuracy/low-performing
    Get fields with low accuracy (< threshold)

POST /api/accuracy/train
    Trigger model retraining based on collected feedback

GET /api/accuracy/field/{document_type}/{field_name}
    Get detailed accuracy for a specific field
"""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ..accuracy import (
    init_accuracy_db,
    record_user_correction,
    get_accuracy_report,
    get_low_accuracy_fields,
    calculate_confidence_weighted_accuracy,
    generate_training_data,
    track_extraction,
)

router = APIRouter(prefix="/api/accuracy", tags=["accuracy"])

# Initialize database on module load
try:
    init_accuracy_db()
except Exception as e:
    import logging
    logging.getLogger(__name__).warning(f"Failed to initialize accuracy DB: {e}")


# Request/Response Models

class FieldCorrection(BaseModel):
    """Single field correction from user."""
    field_name: str = Field(..., description="Name of the field")
    extracted_value: Optional[str] = Field(None, description="Value extracted by system")
    corrected_value: str = Field(..., description="Correct value provided by user")


class FeedbackRequest(BaseModel):
    """User feedback on extraction results."""
    document_id: str = Field(..., description="ID of the document")
    document_type: str = Field(..., description="Type of document (e.g., invoice, receipt)")
    corrections: List[FieldCorrection] = Field(..., description="List of field corrections")


class FeedbackResponse(BaseModel):
    """Response after submitting feedback."""
    success: bool
    message: str
    corrections_recorded: int


class AccuracyMetric(BaseModel):
    """Accuracy metric for a field."""
    document_type: str
    field_name: str
    total_extractions: int
    correct_extractions: int
    accuracy: float
    avg_confidence: float
    last_updated: str


class FieldDetailResponse(BaseModel):
    """Detailed accuracy information for a field."""
    document_type: str
    field_name: str
    simple_accuracy: float
    weighted_accuracy: float
    sample_count: int


class TrainingDataRequest(BaseModel):
    """Request to generate training data."""
    document_type: Optional[str] = Field(None, description="Filter by document type")
    min_confidence: float = Field(0.8, ge=0.0, le=1.0, description="Minimum confidence threshold")


class TrainingDataResponse(BaseModel):
    """Response with generated training data."""
    success: bool
    training_examples_count: int
    message: str


# API Endpoints

@router.post("/feedback", response_model=FeedbackResponse)
async def submit_feedback(request: FeedbackRequest) -> FeedbackResponse:
    """
    Submit user corrections for extracted fields.
    
    This creates a feedback loop that:
    1. Records corrections in the accuracy database
    2. Updates accuracy metrics
    3. Can be used for model retraining
    
    Example:
    ```json
    {
        "document_id": "doc-123",
        "document_type": "invoice",
        "corrections": [
            {
                "field_name": "invoice_number",
                "extracted_value": "INV-001",
                "corrected_value": "INV-1001"
            },
            {
                "field_name": "total_amount",
                "extracted_value": "$150.00",
                "corrected_value": "$1,150.00"
            }
        ]
    }
    ```
    """
    try:
        corrections_count = 0
        
        for correction in request.corrections:
            record_user_correction(
                document_id=request.document_id,
                document_type=request.document_type,
                field_name=correction.field_name,
                extracted_value=correction.extracted_value,
                corrected_value=correction.corrected_value,
            )
            corrections_count += 1
        
        return FeedbackResponse(
            success=True,
            message=f"Successfully recorded {corrections_count} corrections",
            corrections_recorded=corrections_count,
        )
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to record feedback: {str(e)}")


@router.get("/report", response_model=List[AccuracyMetric])
async def get_report(
    document_type: Optional[str] = Query(None, description="Filter by document type")
) -> List[AccuracyMetric]:
    """
    Get accuracy report for all fields or a specific document type.
    
    Returns metrics including:
    - Total number of extractions
    - Number of correct extractions
    - Accuracy percentage
    - Average confidence score
    
    Example response:
    ```json
    [
        {
            "document_type": "invoice",
            "field_name": "invoice_number",
            "total_extractions": 150,
            "correct_extractions": 142,
            "accuracy": 94.67,
            "avg_confidence": 0.89,
            "last_updated": "2026-04-30T10:30:00"
        }
    ]
    ```
    """
    try:
        metrics = get_accuracy_report(document_type)
        return [AccuracyMetric(**m) for m in metrics]
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get report: {str(e)}")


@router.get("/low-performing", response_model=List[AccuracyMetric])
async def get_low_performing(
    threshold: float = Query(70.0, ge=0.0, le=100.0, description="Accuracy threshold percentage")
) -> List[AccuracyMetric]:
    """
    Get fields with accuracy below threshold.
    
    These fields are candidates for ML improvement through:
    - Custom model training
    - Schema adjustments
    - Additional aliases or patterns
    
    Args:
        threshold: Accuracy percentage threshold (default 70%)
    
    Example:
    ```
    GET /api/accuracy/low-performing?threshold=80
    ```
    """
    try:
        metrics = get_low_accuracy_fields(threshold)
        return [AccuracyMetric(**m) for m in metrics]
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get low-performing fields: {str(e)}")


@router.get("/field/{document_type}/{field_name}", response_model=FieldDetailResponse)
async def get_field_detail(document_type: str, field_name: str) -> FieldDetailResponse:
    """
    Get detailed accuracy information for a specific field.
    
    Returns both simple accuracy and confidence-weighted accuracy.
    Confidence-weighted accuracy penalizes high-confidence wrong predictions more.
    
    Example:
    ```
    GET /api/accuracy/field/invoice/invoice_number
    ```
    
    Response:
    ```json
    {
        "document_type": "invoice",
        "field_name": "invoice_number",
        "simple_accuracy": 94.5,
        "weighted_accuracy": 92.3,
        "sample_count": 150
    }
    ```
    """
    try:
        metrics = calculate_confidence_weighted_accuracy(document_type, field_name)
        
        return FieldDetailResponse(
            document_type=document_type,
            field_name=field_name,
            simple_accuracy=metrics['accuracy'],
            weighted_accuracy=metrics['weighted_accuracy'],
            sample_count=metrics['sample_count'],
        )
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get field detail: {str(e)}")


@router.post("/training-data", response_model=TrainingDataResponse)
async def generate_training_data_endpoint(request: TrainingDataRequest) -> TrainingDataResponse:
    """
    Generate training data from high-confidence correct extractions.
    
    This data can be used to train custom spaCy NER models for improved accuracy.
    
    Args:
        document_type: Optional filter by document type
        min_confidence: Minimum confidence score (default 0.8)
    
    Example:
    ```json
    {
        "document_type": "invoice",
        "min_confidence": 0.85
    }
    ```
    
    Returns the count of training examples generated.
    """
    try:
        training_examples = generate_training_data(
            document_type=request.document_type,
            min_confidence=request.min_confidence,
        )
        
        # In production, you would save this to a training file
        # For now, just return the count
        
        return TrainingDataResponse(
            success=True,
            training_examples_count=len(training_examples),
            message=f"Generated {len(training_examples)} training examples",
        )
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate training data: {str(e)}")


@router.get("/dashboard", response_model=Dict[str, Any])
async def get_accuracy_dashboard() -> Dict[str, Any]:
    """
    Get comprehensive accuracy dashboard data.
    
    Returns:
    - Overall accuracy across all document types
    - Top performing fields
    - Low performing fields
    - Recent trends
    
    This is useful for displaying an accuracy monitoring dashboard in the UI.
    """
    try:
        all_metrics = get_accuracy_report()
        low_performing = get_low_accuracy_fields(threshold=70.0)
        
        # Calculate overall statistics
        if all_metrics:
            total_extractions = sum(m['total_extractions'] for m in all_metrics)
            total_correct = sum(m['correct_extractions'] for m in all_metrics)
            overall_accuracy = (total_correct / total_extractions * 100.0) if total_extractions > 0 else 0.0
        else:
            total_extractions = 0
            total_correct = 0
            overall_accuracy = 0.0
        
        # Get top performers
        top_performers = sorted(all_metrics, key=lambda x: x['accuracy'], reverse=True)[:5]
        
        # Group by document type
        by_doc_type: Dict[str, List[dict]] = {}
        for metric in all_metrics:
            dt = metric['document_type']
            if dt not in by_doc_type:
                by_doc_type[dt] = []
            by_doc_type[dt].append(metric)
        
        return {
            "overall": {
                "total_extractions": total_extractions,
                "correct_extractions": total_correct,
                "accuracy": overall_accuracy,
                "document_type_count": len(by_doc_type),
            },
            "top_performers": top_performers,
            "low_performers": low_performing,
            "by_document_type": {
                doc_type: {
                    "total_extractions": sum(m['total_extractions'] for m in metrics),
                    "accuracy": sum(m['accuracy'] * m['total_extractions'] for m in metrics) / sum(m['total_extractions'] for m in metrics) if sum(m['total_extractions'] for m in metrics) > 0 else 0,
                    "field_count": len(metrics),
                }
                for doc_type, metrics in by_doc_type.items()
            }
        }
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get dashboard: {str(e)}")
