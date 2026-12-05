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

try:
    import pytesseract
    from PIL import Image
    _PYTESSERACT_AVAILABLE = True
except ImportError:
    pytesseract = None
    Image = None
    _PYTESSERACT_AVAILABLE = False

try:
    from pdf2image import convert_from_path, pdfinfo_from_path
    _PDF2IMAGE_AVAILABLE = True
except ImportError:
    convert_from_path = None
    pdfinfo_from_path = None
    _PDF2IMAGE_AVAILABLE = False

try:
    from docx import Document as _DocxDocument
    _DOCX_AVAILABLE = True
except ImportError:
    _DocxDocument = None
    _DOCX_AVAILABLE = False

try:
    import openpyxl as _openpyxl
    _OPENPYXL_AVAILABLE = True
except ImportError:
    _openpyxl = None
    _OPENPYXL_AVAILABLE = False

try:
    import xlrd as _xlrd
    _XLRD_AVAILABLE = True
except ImportError:
    _xlrd = None
    _XLRD_AVAILABLE = False

try:
    from pptx import Presentation as _PptxPresentation
    _PPTX_AVAILABLE = True
except ImportError:
    _PptxPresentation = None
    _PPTX_AVAILABLE = False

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
    str(Path(__file__).parent.parent.parent / "poppler" / "Library" / "bin"),  # server/poppler/Library/bin
    str(Path(__file__).parent.parent.parent / "poppler" / "bin"),  # server/poppler/bin
    r"C:\poppler-25.12.0\Library\bin",
    r"C:\poppler-25.12.0\bin",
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

def _require_tesseract() -> None:
    if not _PYTESSERACT_AVAILABLE:
        raise RuntimeError("pytesseract not installed. Run: pip install pytesseract Pillow")
    if not _TESSERACT_PATH:
        raise RuntimeError(
            "Tesseract not found. Install from: https://github.com/UB-Mannheim/tesseract/wiki"
        )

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

def ocr_pdf(file_path: str, lang: str = "eng", dpi: int = 300) -> str:
    """Rasterise every page of a PDF and run OCR on each."""
    _require_tesseract()
    if not _PDF2IMAGE_AVAILABLE:
        raise RuntimeError("pdf2image not installed. Run: pip install pdf2image")
    # Rasterise one page at a time: holding every 300-DPI page in memory at once
    # needs hundreds of MB for a multi-page PDF (and OOMs small instances).
    page_count = int(pdfinfo_from_path(file_path, poppler_path=_POPPLER_PATH)["Pages"])
    pages: List[str] = []
    for n in range(1, page_count + 1):
        img = convert_from_path(
            file_path, dpi=dpi, poppler_path=_POPPLER_PATH, first_page=n, last_page=n
        )[0]
        pages.append(f"--- Page {n} ---\n{ocr_image(img, lang)}")
        img.close()
        del img
    return "\n\n".join(pages)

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

def ocr_docx(file_path: str) -> str:
    """Extract text from a .docx Word document (no Tesseract needed)."""
    if not _DOCX_AVAILABLE:
        raise RuntimeError("python-docx not installed. Run: pip install python-docx")
    doc = _DocxDocument(file_path)
    parts: List[str] = []
    for para in doc.paragraphs:
        if para.text.strip():
            parts.append(para.text)
    for table in doc.tables:
        for row in table.rows:
            row_text = "\t".join(c.text.strip() for c in row.cells if c.text.strip())
            if row_text:
                parts.append(row_text)
    return "\n".join(parts)


def ocr_xlsx(file_path: str) -> str:
    """Extract cell values from a .xlsx Excel workbook (no Tesseract needed)."""
    if not _OPENPYXL_AVAILABLE:
        raise RuntimeError("openpyxl not installed. Run: pip install openpyxl")
    wb = _openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    parts: List[str] = []
    for sheet_name in wb.sheetnames:
        ws = wb[sheet_name]
        parts.append(f"=== Sheet: {sheet_name} ===")
        for row in ws.iter_rows(values_only=True):
            row_text = "\t".join("" if c is None else str(c) for c in row)
            if row_text.strip():
                parts.append(row_text)
    wb.close()
    return "\n".join(parts)


def ocr_xls(file_path: str) -> str:
    """Extract cell values from a legacy .xls Excel workbook (no Tesseract needed)."""
    if not _XLRD_AVAILABLE:
        raise RuntimeError("xlrd not installed. Run: pip install xlrd")
    wb = _xlrd.open_workbook(file_path)
    parts: List[str] = []
    for sheet in wb.sheets():
        parts.append(f"=== Sheet: {sheet.name} ===")
        for row_idx in range(sheet.nrows):
            row_text = "\t".join(str(sheet.cell_value(row_idx, col)) for col in range(sheet.ncols))
            if row_text.strip():
                parts.append(row_text)
    return "\n".join(parts)


def ocr_pptx(file_path: str) -> str:
    """Extract text from a .pptx PowerPoint presentation (no Tesseract needed)."""
    if not _PPTX_AVAILABLE:
        raise RuntimeError("python-pptx not installed. Run: pip install python-pptx")
    prs = _PptxPresentation(file_path)
    parts: List[str] = []
    for i, slide in enumerate(prs.slides, 1):
        slide_parts = [shape.text for shape in slide.shapes if hasattr(shape, "text") and shape.text.strip()]
        if slide_parts:
            parts.append(f"--- Slide {i} ---")
            parts.extend(slide_parts)
    return "\n\n".join(parts)


def _libreoffice_convert_and_ocr(file_path: str, lang: str = "eng") -> str:
    """Convert a legacy/ODF Office file to PDF via LibreOffice then OCR it."""
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise RuntimeError(
            "LibreOffice is required to process .doc/.ppt/.odt/.ods/.odp/.rtf files. "
            "Install from: https://www.libreoffice.org/download/"
        )
    with tempfile.TemporaryDirectory() as tmp_dir:
        proc = subprocess.run(
            [soffice, "--headless", "--convert-to", "pdf", "--outdir", tmp_dir, file_path],
            capture_output=True,
            text=True,
            timeout=120,
        )
        pdf_path = os.path.join(tmp_dir, Path(file_path).stem + ".pdf")
        if not os.path.exists(pdf_path):
            raise RuntimeError(
                f"LibreOffice conversion failed: {proc.stderr.strip() or 'unknown error'}"
            )
        return ocr_pdf(pdf_path, lang)


def run_ocr(file_path: str, lang: str = "eng") -> str:
    """
    Dispatch to the right handler based on file extension.

    Office formats (.docx, .xlsx, .xls, .pptx) use direct text extraction —
    no Tesseract required.  Legacy/ODF formats fall back to LibreOffice PDF
    conversion then image-based OCR.  Images, PDFs, and TIFFs use Tesseract.

    Raises FileNotFoundError, ValueError, or RuntimeError on failure.
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"File not found: {file_path}")

    ext = Path(file_path).suffix.lower()

    # ── Direct text-extraction formats (no Tesseract needed) ──────────────────
    if ext == ".docx":
        return ocr_docx(file_path)
    if ext == ".xlsx":
        return ocr_xlsx(file_path)
    if ext == ".xls":
        return ocr_xls(file_path)
    if ext == ".pptx":
        return ocr_pptx(file_path)
    if ext == ".csv":
        with open(file_path, "r", encoding="utf-8", errors="replace") as fh:
            return fh.read()

    # ── LibreOffice → PDF → OCR (legacy / ODF formats) ────────────────────────
    if ext in (".doc", ".ppt", ".odt", ".ods", ".odp", ".rtf"):
        return _libreoffice_convert_and_ocr(file_path, lang)

    # ── Image-based OCR (Tesseract required) ──────────────────────────────────
    _require_tesseract()

    from PIL import Image as PILImage

    if ext == ".pdf":
        return ocr_pdf(file_path, lang)
    if ext in (".tiff", ".tif"):
        return ocr_tiff(file_path, lang)

    # Fallback: any raster image PIL can open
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

