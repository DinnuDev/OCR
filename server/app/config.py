"""
Application configuration — paths, directory setup, and supported file types.
"""
from pathlib import Path

# Root of the server/ directory
BASE_DIR = Path(__file__).parent.parent

UPLOAD_DIR = BASE_DIR / "uploads"
RESULT_DIR = BASE_DIR / "results"
# Persistent metadata lives in its own subdirectory so it maps cleanly
# to the Docker named volume (ocr_data → /app/data)
DATA_DIR = BASE_DIR / "data"
METADATA_FILE = DATA_DIR / "documents.json"

# Maps file extension → MIME type for every format the app accepts
SUPPORTED_EXTENSIONS: dict[str, str] = {
    ".pdf":  "application/pdf",
    ".png":  "image/png",
    ".jpg":  "image/jpeg",
    ".jpeg": "image/jpeg",
    ".tiff": "image/tiff",
    ".tif":  "image/tiff",
    ".gif":  "image/gif",
    ".bmp":  "image/bmp",
    ".webp": "image/webp",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

# Schema files — one *.json per document type; loaded at runtime by SchemaLoader
SCHEMA_DIR = BASE_DIR / "schemas"

# Ensure required directories exist on import
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
RESULT_DIR.mkdir(parents=True, exist_ok=True)
DATA_DIR.mkdir(parents=True, exist_ok=True)
SCHEMA_DIR.mkdir(parents=True, exist_ok=True)
