# OCR Engine Module
from .engine import (
    run_ocr,
    ocr_image,
    ocr_pdf,
    ocr_tiff,
    ocr_region,
    get_supported_languages,
    check_tesseract_installed,
)

__all__ = [
    'run_ocr',
    'ocr_image',
    'ocr_pdf',
    'ocr_tiff',
    'ocr_region',
    'get_supported_languages',
    'check_tesseract_installed',
]
