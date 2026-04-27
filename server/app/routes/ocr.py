"""
OCR routes — retrieve results, reprocess, region extraction, language list.

OCR text is stored in the encrypted database (documents.ocr_text BLOB).
Original files are read back from the database as needed.
"""
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, Body, HTTPException, Query

from ..crypto import decrypt_bytes, decrypt_text, encrypt_text
from ..database import (
    db_get_document,
    db_get_file_data,
    db_get_ocr_blob,
    db_set_document_failed,
    db_set_ocr_result,
    db_update_document,
)
from ..ocr import check_tesseract_installed, get_supported_languages, ocr_region, run_ocr

router = APIRouter()


def _temp_file_from_db(doc_id: str) -> tuple[str, str]:
    """Decrypt the file from DB and write it to a temp file.

    Returns (tmp_path, name).  Caller must delete the file when done.
    """
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    file_enc = db_get_file_data(doc_id)
    if file_enc is None:
        raise HTTPException(status_code=404, detail="File data not found in database")
    raw = decrypt_bytes(file_enc)
    ext = "." + (doc.get("type") or "bin")
    fd, tmp_path = tempfile.mkstemp(suffix=ext)
    try:
        os.write(fd, raw)
    finally:
        os.close(fd)
    return tmp_path, doc["name"]


@router.get("/ocr/{doc_id}")
async def get_ocr_result(doc_id: str):
    """Return the OCR text for a document, or its current processing status."""
    ocr_blob = db_get_ocr_blob(doc_id)
    if ocr_blob:
        return {"text": decrypt_text(ocr_blob), "status": "completed"}

    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="OCR result not found")

    status = doc["status"]
    messages = {
        "failed":     {"text": "", "status": "failed",     "error":   doc.get("error", "OCR failed")},
        "pending":    {"text": "", "status": "pending",    "message": "OCR not yet started"},
        "processing": {"text": "", "status": "processing", "message": "OCR in progress"},
    }
    if status in messages:
        return messages[status]

    raise HTTPException(status_code=404, detail="OCR result not found")


@router.post("/ocr/{doc_id}/reprocess")
async def reprocess_ocr(doc_id: str, lang: str = Query("eng")):
    """Re-run OCR on a previously uploaded document (synchronous)."""
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")

    tmp_path, _ = _temp_file_from_db(doc_id)
    try:
        text = run_ocr(tmp_path, lang=lang)
        db_set_ocr_result(doc_id, encrypt_text(text), "completed")
        return {"text": text, "status": "completed"}
    except Exception as exc:
        db_set_document_failed(doc_id, str(exc))
        raise HTTPException(status_code=500, detail=f"OCR reprocessing failed: {exc}")
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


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
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")

    lang = extraction_data.get("lang", "eng")
    tmp_path, doc_name = _temp_file_from_db(doc_id)
    result = {}

    try:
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
                        tmp_path, page,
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
            "document_name": doc_name,
            "extracted_data": result,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Extraction failed: {exc}")
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass


@router.get("/languages")
async def get_languages():
    """List available Tesseract OCR language packs."""
    if check_tesseract_installed():
        return {"languages": get_supported_languages()}
    return {"languages": [], "error": "Tesseract not installed"}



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
