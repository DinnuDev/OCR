"""
OCR Engine — Tesseract-backed text extraction for images, PDFs, and TIFFs.

Public API
----------
run_ocr(file_path, lang)            Dispatch to the right handler by extension.
ocr_image(image, lang)              OCR a single PIL Image.
ocr_pdf(file_path, lang, dpi)       OCR every page of a PDF.
ocr_tiff(file_path, lang)           OCR a (possibly multi-page) TIFF.
ocr_region(file_path, page, ...)    OCR a rectangular crop of one page.
check_tesseract_installed()         Return True if Tesseract is ready.
get_supported_languages()           List installed language packs.
"""
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import List, Optional

# ── Optional dependency detection ─────────────────────────────────────────────

try:
    import pytesseract
    from PIL import Image
    _PYTESSERACT_AVAILABLE = True
except ImportError:
    pytesseract = None
    Image = None
    _PYTESSERACT_AVAILABLE = False

try:
    from pdf2image import convert_from_path
    _PDF2IMAGE_AVAILABLE = True
except ImportError:
    convert_from_path = None
    _PDF2IMAGE_AVAILABLE = False

# ── Path discovery ─────────────────────────────────────────────────────────────

_TESSERACT_CANDIDATES: List[str] = [
    r"C:\Program Files\Tesseract-OCR\tesseract.exe",
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    r"C:\Tesseract-OCR\tesseract.exe",
    rf"C:\Users\{os.environ.get('USERNAME', '')}\AppData\Local\Programs\Tesseract-OCR\tesseract.exe",
    "/usr/bin/tesseract",
    "/usr/local/bin/tesseract",
    "/opt/homebrew/bin/tesseract",
]

_POPPLER_CANDIDATES: List[str] = [
    r"C:\Program Files\poppler\poppler-25.12.0\Library\bin",
    r"C:\Program Files\poppler\Library\bin",
    r"C:\poppler\Library\bin",
    r"C:\poppler\bin",
]


def _find_executable(env_var: str, candidates: List[str], which_name: str) -> Optional[str]:
    """Resolve an executable path: env override → candidate list → system PATH."""
    env_val = os.environ.get(env_var, "")
    if env_val and os.path.exists(env_val):
        return env_val
    for candidate in candidates:
        if os.path.exists(candidate):
            return candidate
    return shutil.which(which_name)


_POPPLER_PATH: Optional[str] = _find_executable("POPPLER_PATH", _POPPLER_CANDIDATES, "pdftoppm")


def _init_tesseract() -> Optional[str]:
    """Locate Tesseract, configure pytesseract, and return the path (or None)."""
    if not _PYTESSERACT_AVAILABLE:
        print("WARNING: pytesseract not installed. Run: pip install pytesseract Pillow")
        return None

    path = _find_executable("TESSERACT_CMD", _TESSERACT_CANDIDATES, "tesseract")
    if path:
        pytesseract.pytesseract.tesseract_cmd = path
        print(f"[OK] Tesseract found at: {path}")
    else:
        print(
            "WARNING: Tesseract OCR not found.\n"
            "  Windows : https://github.com/UB-Mannheim/tesseract/wiki\n"
            "  macOS   : brew install tesseract\n"
            "  Linux   : sudo apt-get install tesseract-ocr"
        )
    return path


_TESSERACT_PATH: Optional[str] = _init_tesseract()

# ── Dependency guard ───────────────────────────────────────────────────────────

def _require_tesseract() -> None:
    if not _PYTESSERACT_AVAILABLE:
        raise RuntimeError("pytesseract not installed. Run: pip install pytesseract Pillow")
    if not _TESSERACT_PATH:
        raise RuntimeError(
            "Tesseract not found. Install from: https://github.com/UB-Mannheim/tesseract/wiki"
        )

# ── Core OCR function ──────────────────────────────────────────────────────────

def ocr_image(image, lang: str = "eng") -> str:
    """
    Run Tesseract on a single PIL Image and return the extracted text.

    Uses subprocess with CREATE_NEW_PROCESS_GROUP on Windows so that
    uvicorn --reload Ctrl+C signals don't terminate the Tesseract child
    process (which caused STATUS_CONTROL_C_EXIT / exit code 3221225786).
    """
    _require_tesseract()

    if image.mode not in ("RGB", "L"):
        image = image.convert("RGB")

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp_path = tmp.name

    try:
        image.save(tmp_path, "PNG")
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        result = subprocess.run(
            [_TESSERACT_PATH, tmp_path, "stdout", "-l", lang, "--psm", "3"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=flags,
        )
        return result.stdout.strip()
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


def _ocr_pages(images: list, lang: str) -> str:
    """OCR a list of PIL images and concatenate results with page headers."""
    pages = [f"--- Page {i + 1} ---\n{ocr_image(img, lang)}" for i, img in enumerate(images)]
    return "\n\n".join(pages)

# ── Format-specific handlers ───────────────────────────────────────────────────

def ocr_pdf(file_path: str, lang: str = "eng", dpi: int = 300) -> str:
    """Rasterise every page of a PDF and run OCR on each."""
    _require_tesseract()
    if not _PDF2IMAGE_AVAILABLE:
        raise RuntimeError("pdf2image not installed. Run: pip install pdf2image")
    images = convert_from_path(file_path, dpi=dpi, poppler_path=_POPPLER_PATH)
    return _ocr_pages(images, lang)


def ocr_tiff(file_path: str, lang: str = "eng") -> str:
    """Extract text from a (possibly multi-page) TIFF file."""
    _require_tesseract()
    from PIL import Image as PILImage

    src = PILImage.open(file_path)
    images = []
    for page_num in range(9999):
        try:
            src.seek(page_num)
            images.append(src.copy())
        except EOFError:
            break

    return _ocr_pages(images, lang)


def run_ocr(file_path: str, lang: str = "eng") -> str:
    """
    Dispatch to the right OCR handler based on file extension.

    Raises FileNotFoundError, ValueError, or RuntimeError on failure.
    """
    _require_tesseract()

    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")

    from PIL import Image as PILImage

    ext = Path(file_path).suffix.lower()
    if ext == ".pdf":
        return ocr_pdf(file_path, lang)
    if ext in (".tiff", ".tif"):
        return ocr_tiff(file_path, lang)

    # Images (PNG, JPEG, BMP, WebP, GIF, etc.)
    return ocr_image(PILImage.open(file_path), lang)


def ocr_region(
    file_path: str,
    page: int,
    x: float,
    y: float,
    width: float,
    height: float,
    lang: str = "eng",
    dpi: int = 300,
) -> str:
    """
    OCR a rectangular region of a specific page.

    Coordinates are in pixels relative to the rendered image dimensions.
    Returns an empty string if the crop box is invalid or zero-area.
    """
    _require_tesseract()

    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")

    from PIL import Image as PILImage

    ext = Path(file_path).suffix.lower()
    if ext == ".pdf":
        if not _PDF2IMAGE_AVAILABLE:
            raise RuntimeError("pdf2image not installed. Run: pip install pdf2image")
        pages = convert_from_path(file_path, dpi=dpi, poppler_path=_POPPLER_PATH)
        if not (1 <= page <= len(pages)):
            raise ValueError(f"Page {page} is out of range (1–{len(pages)})")
        image = pages[page - 1]
    elif ext in (".tiff", ".tif"):
        src = PILImage.open(file_path)
        src.seek(page - 1)
        image = src.copy()
    else:
        image = PILImage.open(file_path)

    img_w, img_h = image.size
    box = (
        max(0, int(x)),
        max(0, int(y)),
        min(img_w, int(x + width)),
        min(img_h, int(y + height)),
    )
    if box[0] >= box[2] or box[1] >= box[3]:
        return ""

    return ocr_image(image.crop(box), lang)

# ── Public helpers ─────────────────────────────────────────────────────────────

def check_tesseract_installed() -> bool:
    """Return True when Tesseract is reachable and reports a version."""
    if not _PYTESSERACT_AVAILABLE or not _TESSERACT_PATH:
        return False
    try:
        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def get_supported_languages() -> List[str]:
    """Return a list of installed Tesseract language codes."""
    if not _PYTESSERACT_AVAILABLE or not _TESSERACT_PATH:
        return ["eng"]
    try:
        return pytesseract.get_languages()
    except Exception:
        return ["eng"]

