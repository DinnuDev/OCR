"""
OCR post-processing package.

Typical usage
-------------
from app.postprocessing import OCRProcessor

processor = OCRProcessor()           # loads schemas from server/schemas/
result = processor.process(raw_text)
print(result.to_dict())
"""

from .classifier import classify_document, register_keywords
from .cleaner import clean_data
from .extractor import extract_fields
from .normalizer import normalize_text
from .pipeline import OCRProcessor, ProcessResult
from .schema_loader import SchemaLoader
from .validator import Validator

__all__ = [
    "OCRProcessor",
    "ProcessResult",
    "normalize_text",
    "classify_document",
    "register_keywords",
    "SchemaLoader",
    "extract_fields",
    "clean_data",
    "Validator",
]
