"""
OCR routes — retrieve results, reprocess, region extraction, language list.
"""
from pathlib import Path

from fastapi import APIRouter, Body, HTTPException, Query

from ..config import UPLOAD_DIR
from ..crypto import decrypt_text, decrypted_temp_file, encrypt_text
from ..ocr import check_tesseract_installed, get_supported_languages, ocr_region, run_ocr
from ..storage import get_doc_or_404, load_documents, result_path, save_documents

router = APIRouter()


@router.get("/ocr/{doc_id}")
async def get_ocr_result(doc_id: str):
    """Return the OCR text for a document, or its current processing status."""
    rp = result_path(doc_id)
    if rp.exists():
        return {"text": decrypt_text(rp.read_bytes()), "status": "completed"}

    documents = load_documents()
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="OCR result not found")

    status = documents[doc_id]["status"]
    messages = {
        "failed":     {"text": "", "status": "failed",     "error":   documents[doc_id].get("error", "OCR failed")},
        "pending":    {"text": "", "status": "pending",    "message": "OCR not yet started"},
        "processing": {"text": "", "status": "processing", "message": "OCR in progress"},
    }
    if status in messages:
        return messages[status]

    raise HTTPException(status_code=404, detail="OCR result not found")


@router.post("/ocr/{doc_id}/reprocess")
async def reprocess_ocr(doc_id: str, lang: str = Query("eng")):
    """Re-run OCR on a previously uploaded document (synchronous)."""
    documents = load_documents()
    doc = get_doc_or_404(documents, doc_id)

    file_path = Path(doc.get("file_path", ""))
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Original file not found")

    try:
        with decrypted_temp_file(file_path) as tmp_path:
            text = run_ocr(str(tmp_path), lang=lang)
        rp = result_path(doc_id)
        rp.write_bytes(encrypt_text(text))
        doc.update({"status": "completed", "ocr_result_path": str(rp)})
        doc.pop("error", None)
        save_documents(documents)
        return {"text": text, "status": "completed"}
    except Exception as exc:
        doc.update({"status": "failed", "error": str(exc)})
        save_documents(documents)
        raise HTTPException(status_code=500, detail=f"OCR reprocessing failed: {exc}")


@router.post("/extract/{doc_id}")
async def extract_data(doc_id: str, extraction_data: dict = Body(...)):
    """
    Extract OCR text from specific coordinates within a document.

    Expected body:
    {
        "lang": "eng",
        "sections": [
            {
                "type": "section",
                "name": "header",
                "page": 1,
                "coordinates": {"x": 0, "y": 0, "width": 200, "height": 50},
                "children": [
                    {
                        "name": "invoice_number",
                        "type": "text",
                        "page": 1,
                        "coordinates": {"x": 10, "y": 5, "width": 100, "height": 20}
                    }
                ]
            }
        ]
    }
    """
    documents = load_documents()
    doc = get_doc_or_404(documents, doc_id)

    file_path = Path(doc.get("file_path", ""))
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    lang = extraction_data.get("lang", "eng")
    result = {}

    try:
        with decrypted_temp_file(file_path) as tmp_path:
            for section in extraction_data.get("sections", []):
                if section.get("type") != "section" or not section.get("name"):
                    continue

                section_name = section["name"]
                section_data = {}

                if section.get("coordinates"):
                    section_data["_metadata"] = {
                        "page": section.get("page", 1),
                        "coordinates": section["coordinates"],
                        "status": "extracted",
                    }

                for child in section.get("children", []):
                    if child.get("type") == "section" or not child.get("name"):
                        continue

                    coords = child.get("coordinates", {})
                    if not all(k in coords for k in ("x", "y", "width", "height")):
                        continue

                    page = child.get("page", 1)
                    field_name = child["name"]

                    try:
                        text = ocr_region(
                            str(tmp_path), page,
                            coords["x"], coords["y"], coords["width"], coords["height"],
                            lang,
                        )
                        section_data[field_name] = {
                            "value": text.strip(),
                            "type": child.get("type", "text"),
                            "coordinates": coords,
                            "page": page,
                            "extractionMethod": "OCR",
                        }
                    except Exception as exc:
                        section_data[field_name] = {
                            "value": "",
                            "type": child.get("type", "text"),
                            "coordinates": coords,
                            "page": page,
                            "error": str(exc),
                        }

                result[section_name] = section_data

        return {
            "document_id": doc_id,
            "document_name": doc["name"],
            "extracted_data": result,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Extraction failed: {exc}")


@router.get("/languages")
async def get_languages():
    """List available Tesseract OCR language packs."""
    if check_tesseract_installed():
        return {"languages": get_supported_languages()}
    return {"languages": [], "error": "Tesseract not installed"}
