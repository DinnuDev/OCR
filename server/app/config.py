"""
Application configuration — paths, directory setup, and supported file types.
"""
from pathlib import Path

BASE_DIR = Path(__file__).parent.parent

UPLOAD_DIR = BASE_DIR / "uploads"
RESULT_DIR = BASE_DIR / "results"

DATA_DIR = BASE_DIR / "data"
METADATA_FILE = DATA_DIR / "documents.json"

SUPPORTED_EXTENSIONS: dict[str, str] = {
    # Images
    ".png":  "image/png",
    ".jpg":  "image/jpeg",
    ".jpeg": "image/jpeg",
    ".tiff": "image/tiff",
    ".tif":  "image/tiff",
    ".gif":  "image/gif",
    ".bmp":  "image/bmp",
    ".webp": "image/webp",
    # PDF
    ".pdf":  "application/pdf",
    # Microsoft Office (modern)
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    # Microsoft Office (legacy)
    ".doc":  "application/msword",
    ".xls":  "application/vnd.ms-excel",
    ".ppt":  "application/vnd.ms-powerpoint",
    # OpenDocument
    ".odt":  "application/vnd.oasis.opendocument.text",
    ".ods":  "application/vnd.oasis.opendocument.spreadsheet",
    ".odp":  "application/vnd.oasis.opendocument.presentation",
    # Text
    ".csv":  "text/csv",
    ".rtf":  "application/rtf",
    ".txt":  "text/plain",
}

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
RESULT_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)
