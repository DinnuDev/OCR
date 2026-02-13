"""
OCR Engine using Tesseract
Supports: PDF, TIFF, PNG, JPG, and other image formats
"""
import os
import tempfile
from pathlib import Path
from typing import List, Optional
import pytesseract
from PIL import Image
from pdf2image import convert_from_path

# Configure Tesseract path for Windows
# Update this path if Tesseract is installed elsewhere
TESSERACT_CMD = os.environ.get(
    'TESSERACT_CMD',
    r'C:\Program Files\Tesseract-OCR\tesseract.exe'
)

# Check common installation paths
COMMON_PATHS = [
    r'C:\Program Files\Tesseract-OCR\tesseract.exe',
    r'C:\Program Files (x86)\Tesseract-OCR\tesseract.exe',
    r'C:\Tesseract-OCR\tesseract.exe',
    r'C:\Users\{}\AppData\Local\Programs\Tesseract-OCR\tesseract.exe'.format(os.environ.get('USERNAME', '')),
]

def find_tesseract():
    """Find Tesseract executable"""
    if os.path.exists(TESSERACT_CMD):
        return TESSERACT_CMD
    
    for path in COMMON_PATHS:
        if os.path.exists(path):
            return path
    
    # Try system PATH
    import shutil
    tesseract_path = shutil.which('tesseract')
    if tesseract_path:
        return tesseract_path
    
    return None

# Set Tesseract command
tesseract_path = find_tesseract()
if tesseract_path:
    pytesseract.pytesseract.tesseract_cmd = tesseract_path
    print(f"Tesseract found at: {tesseract_path}")
else:
    print("WARNING: Tesseract not found. Please install Tesseract OCR.")
    print("Download from: https://github.com/UB-Mannheim/tesseract/wiki")


def ocr_image(image: Image.Image, lang: str = 'eng') -> str:
    """
    Perform OCR on a single image
    
    Args:
        image: PIL Image object
        lang: Language code for OCR (default: English)
    
    Returns:
        Extracted text string
    """
    try:
        # Convert to RGB if necessary (handles RGBA, grayscale, etc.)
        if image.mode not in ('RGB', 'L'):
            image = image.convert('RGB')
        
        # Perform OCR
        text = pytesseract.image_to_string(image, lang=lang)
        return text.strip()
    except Exception as e:
        raise RuntimeError(f"OCR failed: {str(e)}")


def ocr_pdf(file_path: str, lang: str = 'eng', dpi: int = 300) -> str:
    """
    Perform OCR on a PDF file
    
    Args:
        file_path: Path to the PDF file
        lang: Language code for OCR
        dpi: DPI for PDF to image conversion
    
    Returns:
        Extracted text from all pages
    """
    try:
        # Convert PDF pages to images
        images = convert_from_path(file_path, dpi=dpi)
        
        # OCR each page
        texts = []
        for i, image in enumerate(images):
            page_text = ocr_image(image, lang)
            texts.append(f"--- Page {i + 1} ---\n{page_text}")
        
        return "\n\n".join(texts)
    except Exception as e:
        raise RuntimeError(f"PDF OCR failed: {str(e)}")


def ocr_tiff(file_path: str, lang: str = 'eng') -> str:
    """
    Perform OCR on a TIFF file (supports multi-page)
    
    Args:
        file_path: Path to the TIFF file
        lang: Language code for OCR
    
    Returns:
        Extracted text from all pages
    """
    try:
        image = Image.open(file_path)
        texts = []
        
        # Handle multi-page TIFF
        page_num = 0
        while True:
            try:
                image.seek(page_num)
                page_text = ocr_image(image.copy(), lang)
                texts.append(f"--- Page {page_num + 1} ---\n{page_text}")
                page_num += 1
            except EOFError:
                break
        
        return "\n\n".join(texts)
    except Exception as e:
        raise RuntimeError(f"TIFF OCR failed: {str(e)}")


def run_ocr(file_path: str, lang: str = 'eng') -> str:
    """
    Main OCR function - automatically detects file type and processes
    
    Args:
        file_path: Path to the file
        lang: Language code for OCR (default: 'eng')
    
    Returns:
        Extracted text
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")
    
    # Get file extension
    ext = Path(file_path).suffix.lower()
    
    try:
        if ext == '.pdf':
            return ocr_pdf(file_path, lang)
        elif ext in ['.tiff', '.tif']:
            return ocr_tiff(file_path, lang)
        elif ext in ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp']:
            image = Image.open(file_path)
            return ocr_image(image, lang)
        else:
            # Try to open as image anyway
            try:
                image = Image.open(file_path)
                return ocr_image(image, lang)
            except:
                raise ValueError(f"Unsupported file type: {ext}")
    except Exception as e:
        raise RuntimeError(f"OCR processing failed: {str(e)}")


def get_supported_languages() -> List[str]:
    """Get list of available Tesseract languages"""
    try:
        langs = pytesseract.get_languages()
        return langs
    except:
        return ['eng']  # Default fallback


def check_tesseract_installed() -> bool:
    """Check if Tesseract is properly installed"""
    try:
        version = pytesseract.get_tesseract_version()
        return True
    except:
        return False
