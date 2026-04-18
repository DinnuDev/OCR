"""
OCR Engine using Tesseract
Supports: PDF, TIFF, PNG, JPG, and other image formats
"""
import os
import tempfile
from pathlib import Path
from typing import List, Optional

# Poppler bin directory for pdf2image (passed explicitly so PATH is not required)
_POPPLER_CANDIDATES = [
    r'C:\Program Files\poppler\poppler-25.12.0\Library\bin',
    r'C:\Program Files\poppler\Library\bin',
    r'C:\poppler\Library\bin',
    r'C:\poppler\bin',
]

def _find_poppler_path() -> Optional[str]:
    env = os.environ.get('POPPLER_PATH')
    if env and os.path.isdir(env):
        return env
    for c in _POPPLER_CANDIDATES:
        if os.path.isdir(c):
            return c
    import shutil
    if shutil.which('pdftoppm'):
        return None  # already on PATH
    return None

POPPLER_PATH: Optional[str] = _find_poppler_path()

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
    '/usr/bin/tesseract',  # Linux
    '/usr/local/bin/tesseract',  # macOS Homebrew
    '/opt/homebrew/bin/tesseract',  # macOS Apple Silicon
]

# Try to import pytesseract
try:
    import pytesseract
    from PIL import Image
    PYTESSERACT_AVAILABLE = True
except ImportError:
    PYTESSERACT_AVAILABLE = False
    pytesseract = None
    Image = None

# Try to import pdf2image
try:
    from pdf2image import convert_from_path
    PDF2IMAGE_AVAILABLE = True
except ImportError:
    PDF2IMAGE_AVAILABLE = False
    convert_from_path = None


def find_tesseract():
    """Find Tesseract executable"""
    if not PYTESSERACT_AVAILABLE:
        return None
        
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


# Set Tesseract command if available
_tesseract_path = None
_tesseract_initialized = False

def initialize_tesseract():
    """Initialize Tesseract configuration"""
    global _tesseract_path, _tesseract_initialized
    
    if _tesseract_initialized:
        return _tesseract_path
    
    _tesseract_initialized = True
    
    if not PYTESSERACT_AVAILABLE:
        print("WARNING: pytesseract module not installed.")
        print("Install with: pip install pytesseract Pillow")
        return None
    
    _tesseract_path = find_tesseract()
    
    if _tesseract_path:
        pytesseract.pytesseract.tesseract_cmd = _tesseract_path
        print(f"[OK] Tesseract found at: {_tesseract_path}")
    else:
        print("=" * 60)
        print("WARNING: Tesseract OCR is not installed!")
        print("=" * 60)
        print("\nTo install Tesseract:")
        print("\n  Windows:")
        print("    1. Download from: https://github.com/UB-Mannheim/tesseract/wiki")
        print("    2. Run the installer (use default path)")
        print("    3. Add to PATH or set TESSERACT_CMD environment variable")
        print("\n  macOS:")
        print("    brew install tesseract")
        print("\n  Linux (Ubuntu/Debian):")
        print("    sudo apt-get install tesseract-ocr")
        print("\n  Linux (Fedora):")
        print("    sudo dnf install tesseract")
        print("=" * 60)
    
    return _tesseract_path

# Initialize on module load
initialize_tesseract()


def _check_dependencies():
    """Check if required dependencies are available"""
    if not PYTESSERACT_AVAILABLE:
        raise RuntimeError(
            "pytesseract module is not installed. "
            "Install with: pip install pytesseract Pillow"
        )
    
    if not _tesseract_path:
        raise RuntimeError(
            "Tesseract OCR is not installed or not found in PATH. "
            "Please install Tesseract from: https://github.com/UB-Mannheim/tesseract/wiki"
        )


def ocr_image(image, lang: str = 'eng') -> str:
    """
    Perform OCR on a single image.

    Calls Tesseract directly via subprocess with CREATE_NEW_PROCESS_GROUP so
    that uvicorn --reload Ctrl+C signals do not kill the Tesseract child process
    (which caused STATUS_CONTROL_C_EXIT / exit code 3221225786).
    """
    import subprocess
    import tempfile

    _check_dependencies()

    try:
        if image.mode not in ('RGB', 'L'):
            image = image.convert('RGB')

        with tempfile.NamedTemporaryFile(suffix='.png', delete=False) as tmp:
            tmp_path = tmp.name

        try:
            image.save(tmp_path, 'PNG')

            # Isolate the child process from the parent's Ctrl+C signal group
            flags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == 'nt' else 0
            cmd = [_tesseract_path, tmp_path, 'stdout', '-l', lang, '--psm', '3']
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding='utf-8',
                errors='replace',
                creationflags=flags,
            )
            return result.stdout.strip()
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
    except RuntimeError:
        raise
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
    _check_dependencies()
    
    if not PDF2IMAGE_AVAILABLE:
        raise RuntimeError(
            "pdf2image module is not installed. "
            "Install with: pip install pdf2image"
        )
    
    try:
        # Convert PDF pages to images
        images = convert_from_path(file_path, dpi=dpi, poppler_path=POPPLER_PATH)
        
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
    _check_dependencies()
    
    try:
        from PIL import Image as PILImage
        image = PILImage.open(file_path)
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
    _check_dependencies()
    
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
            from PIL import Image as PILImage
            image = PILImage.open(file_path)
            return ocr_image(image, lang)
        else:
            # Try to open as image anyway
            try:
                from PIL import Image as PILImage
                image = PILImage.open(file_path)
                return ocr_image(image, lang)
            except Exception:
                raise ValueError(f"Unsupported file type: {ext}")
    except RuntimeError:
        raise
    except Exception as e:
        raise RuntimeError(f"OCR processing failed: {str(e)}")


def get_supported_languages() -> List[str]:
    """Get list of available Tesseract languages"""
    if not PYTESSERACT_AVAILABLE or not _tesseract_path:
        return ['eng']
    
    try:
        langs = pytesseract.get_languages()
        return langs
    except Exception:
        return ['eng']  # Default fallback


def check_tesseract_installed() -> bool:
    """Check if Tesseract is properly installed"""
    if not PYTESSERACT_AVAILABLE:
        return False
    
    if not _tesseract_path:
        return False
    
    try:
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def ocr_region(file_path: str, page: int, x: float, y: float, width: float, height: float, lang: str = 'eng', dpi: int = 300) -> str:
    """
    Perform OCR on a specific region of a document
    
    Args:
        file_path: Path to the file
        page: Page number (1-indexed)
        x: X coordinate of top-left corner
        y: Y coordinate of top-left corner
        width: Width of the region
        height: Height of the region
        lang: Language code for OCR
        dpi: DPI for PDF to image conversion
    
    Returns:
        Extracted text from the region
    """
    _check_dependencies()
    
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")
    
    ext = Path(file_path).suffix.lower()
    
    try:
        from PIL import Image as PILImage
        
        if ext == '.pdf':
            if not PDF2IMAGE_AVAILABLE:
                raise RuntimeError("pdf2image module is not installed")
            
            images = convert_from_path(file_path, dpi=dpi, poppler_path=POPPLER_PATH)
            if page < 1 or page > len(images):
                raise ValueError(f"Invalid page number: {page}")
            
            image = images[page - 1]
        elif ext in ['.tiff', '.tif']:
            image = PILImage.open(file_path)
            image.seek(page - 1)
            image = image.copy()
        elif ext in ['.png', '.jpg', '.jpeg', '.gif', '.bmp', '.webp']:
            image = PILImage.open(file_path)
        else:
            image = PILImage.open(file_path)
        
        img_width, img_height = image.size
        
        left = max(0, int(x))
        top = max(0, int(y))
        right = min(img_width, int(x + width))
        bottom = min(img_height, int(y + height))
        
        if left >= right or top >= bottom:
            return ""
        
        cropped = image.crop((left, top, right, bottom))
        
        text = ocr_image(cropped, lang)
        return text
        
    except RuntimeError:
        raise
    except Exception as e:
        raise RuntimeError(f"Region OCR failed: {str(e)}")
