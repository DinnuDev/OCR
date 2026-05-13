"""
Coordinate-based checkbox, radio button, and form element extractor.

Uses Tesseract word-level bounding boxes combined with image analysis
to detect checkbox / radio-button state and associate each element with
its nearest text label.

Public API
----------
extract_form_elements(image_or_path, lang="eng") -> List[FormElement]
    Detect all checkboxes/radios on one image (PIL Image or file path).

extract_form_elements_from_pdf(pdf_bytes, lang="eng", dpi=200) -> List[PageElements]
    Run extraction on every page of a PDF.

A FormElement is a dict with keys:
    type          "checkbox" | "radio" | "text_field"
    checked       bool (for checkbox/radio) | None (for text_field)
    label         str  — nearest text found beside the element
    label_side    "right" | "left" | "above" | "below"
    value         str  — text inside the field (for text_field) | "" otherwise
    x, y          int  — top-left corner in pixels
    w, h          int  — width/height in pixels
    page          int  — 1-based page number
    confidence    float 0-1
"""
from __future__ import annotations

import io
import logging
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

logger = logging.getLogger(__name__)

# ── optional dependencies ────────────────────────────────────────────────────
try:
    from PIL import Image, ImageFilter, ImageOps
    _PIL_AVAILABLE = True
except ImportError:
    Image = None  # type: ignore
    _PIL_AVAILABLE = False

try:
    import pytesseract
    _TESSERACT_AVAILABLE = True
except ImportError:
    pytesseract = None  # type: ignore
    _TESSERACT_AVAILABLE = False

try:
    import numpy as np
    _NUMPY_AVAILABLE = True
except ImportError:
    np = None  # type: ignore
    _NUMPY_AVAILABLE = False


# ── data types ───────────────────────────────────────────────────────────────

@dataclass
class FormElement:
    type: str            # "checkbox" | "radio" | "text_field"
    checked: Optional[bool]
    label: str
    label_side: str      # "right" | "left" | "above" | "below" | "none"
    value: str           # text inside for text_field, or "" for checkbox/radio
    x: int
    y: int
    w: int
    h: int
    page: int
    confidence: float

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class PageElements:
    page: int
    width: int
    height: int
    elements: List[FormElement] = field(default_factory=list)
    words: List[Dict[str, Any]] = field(default_factory=list)  # raw Tesseract word boxes

    def to_dict(self) -> Dict[str, Any]:
        return {
            "page": self.page,
            "width": self.width,
            "height": self.height,
            "elements": [e.to_dict() for e in self.elements],
            "words": self.words,
        }


# ── helpers ──────────────────────────────────────────────────────────────────

def _bbox_center(x: int, y: int, w: int, h: int) -> Tuple[float, float]:
    return x + w / 2, y + h / 2


def _distance(cx1: float, cy1: float, cx2: float, cy2: float) -> float:
    return ((cx1 - cx2) ** 2 + (cy1 - cy2) ** 2) ** 0.5


def _find_nearest_text(
    cx: float, cy: float,
    words: List[Dict[str, Any]],
    max_distance: int = 300,
    prefer_right: bool = True,
) -> Tuple[str, str]:
    """
    Find the text label nearest to a form element center (cx, cy).

    Returns (combined_label, side) where side is one of right/left/above/below.
    Concatenates consecutive words on the same dominant side up to a gap limit.
    """
    if not words:
        return "", "none"

    # Score each word: prefer words to the right (most common for forms)
    candidates = []
    for w in words:
        wx, wy, ww, wh = w["x"], w["y"], w["w"], w["h"]
        wcx, wcy = _bbox_center(wx, wy, ww, wh)
        dist = _distance(cx, cy, wcx, wcy)
        if dist > max_distance:
            continue

        dx = wcx - cx
        dy = wcy - cy
        if abs(dx) >= abs(dy):
            side = "right" if dx > 0 else "left"
        else:
            side = "below" if dy > 0 else "above"

        # Boost right-side candidates on forms
        score = dist - (30 if side == "right" and prefer_right else 0)
        candidates.append((score, side, w["text"], wx, wy, ww, wh))

    if not candidates:
        return "", "none"

    candidates.sort(key=lambda c: c[0])
    best_side = candidates[0][1]
    best_y_band = candidates[0][6] // 2  # half-height tolerance

    # Collect all words on the same side within the same horizontal band
    same_side = [
        c for c in candidates
        if c[1] == best_side and abs(c[4] - candidates[0][4]) <= best_y_band
    ]
    # Sort by x for left→right reading order
    same_side.sort(key=lambda c: c[3])
    label = " ".join(c[2] for c in same_side if c[2].strip())
    return label.strip(), best_side


def _get_word_boxes(image: Any, lang: str = "eng") -> List[Dict[str, Any]]:
    """
    Run Tesseract image_to_data and return word-level bounding boxes.
    Filters to non-empty words with confidence > 30.
    """
    if not _TESSERACT_AVAILABLE or not _PIL_AVAILABLE:
        return []

    try:
        data = pytesseract.image_to_data(
            image, lang=lang, output_type=pytesseract.Output.DICT
        )
    except Exception as exc:
        logger.warning(f"Tesseract word data extraction failed: {exc}")
        return []

    words = []
    n = len(data["text"])
    for i in range(n):
        text = data["text"][i].strip()
        conf = int(data["conf"][i]) if data["conf"][i] != -1 else 0
        if not text or conf < 30:
            continue
        words.append({
            "text": text,
            "x": data["left"][i],
            "y": data["top"][i],
            "w": data["width"][i],
            "h": data["height"][i],
            "conf": conf,
        })
    return words


def _detect_checkboxes_by_contour(
    image: Any,
    page: int = 1,
    words: Optional[List[Dict[str, Any]]] = None,
) -> List[FormElement]:
    """
    Detect checkbox and radio button shapes using contour analysis.

    Strategy:
      1. Convert to grayscale → adaptive threshold → find contours.
      2. Filter contours by area (small squares/circles typical of form elements).
      3. Classify square-ish as checkbox, circular as radio.
      4. Determine filled/empty by checking pixel density inside the contour.
      5. Find nearest text label from Tesseract word boxes.
    """
    if not _NUMPY_AVAILABLE or not _PIL_AVAILABLE:
        return _detect_checkboxes_by_text_hints(words or [], page)

    try:
        import numpy as _np

        # Convert PIL to numpy grayscale
        gray = image.convert("L")
        arr = _np.array(gray)

        # Adaptive threshold to handle varying lighting
        # Simple manual threshold: Otsu's method approximation
        threshold = int(_np.mean(arr) * 0.85)
        binary = (arr < threshold).astype(_np.uint8) * 255

        elements: List[FormElement] = []
        h_img, w_img = arr.shape

        # Sliding window approach: scan for small square/rectangular blobs
        # that are distinct from surrounding text
        step = 4
        min_size, max_size = 8, 40  # pixels — typical checkbox is 10-30px

        visited = _np.zeros_like(binary, dtype=bool)
        wds = words or []

        for y in range(0, h_img - min_size, step):
            for x in range(0, w_img - min_size, step):
                if visited[y, x]:
                    continue

                # Look for a dark region that fits checkbox dimensions
                region = binary[y:y + max_size, x:x + max_size]
                if region.size == 0:
                    continue

                # Check if top-left corner suggests a box edge
                edge_top = int(_np.mean(region[:2, :]))
                edge_left = int(_np.mean(region[:, :2]))

                if edge_top < 50 and edge_left < 50:
                    # Found a dark corner — try to estimate box dimensions
                    # Find the extent of the dark border
                    box_h = 0
                    for dy in range(min(max_size, h_img - y)):
                        if _np.mean(binary[y + dy, x:x + 4]) < 80:
                            box_h = dy
                    box_w = 0
                    for dx in range(min(max_size, w_img - x)):
                        if _np.mean(binary[y:y + 4, x + dx]) < 80:
                            box_w = dx

                    if box_w < min_size or box_h < min_size:
                        continue
                    if box_w > max_size * 2 or box_h > max_size * 2:
                        continue

                    aspect = box_w / max(box_h, 1)
                    if not (0.5 <= aspect <= 2.0):
                        continue

                    # Mark visited to avoid duplicate detections nearby
                    visited[y:y + box_h, x:x + box_w] = True

                    # Determine filled vs empty by interior pixel density
                    interior = binary[y + 2:y + box_h - 2, x + 2:x + box_w - 2]
                    if interior.size == 0:
                        continue
                    dark_ratio = float(_np.mean(interior < 128)) / 1.0
                    checked = dark_ratio > 0.25

                    # Classify shape
                    elem_type = "radio" if 0.7 <= aspect <= 1.3 and box_w <= 20 else "checkbox"

                    # Find label
                    cx, cy = _bbox_center(x, y, box_w, box_h)
                    label, side = _find_nearest_text(cx, cy, wds, max_distance=250)

                    elements.append(FormElement(
                        type=elem_type,
                        checked=checked,
                        label=label,
                        label_side=side,
                        value="",
                        x=x, y=y, w=box_w, h=box_h,
                        page=page,
                        confidence=0.7 if label else 0.5,
                    ))

        return elements

    except Exception as exc:
        logger.warning(f"Contour-based checkbox detection failed: {exc}")
        return _detect_checkboxes_by_text_hints(words or [], page)


def _detect_checkboxes_by_text_hints(
    words: List[Dict[str, Any]], page: int
) -> List[FormElement]:
    """
    Fallback: find checkbox/radio hints purely from OCR text patterns.
    Detects patterns like: □ label, ☐ label, [ ] label, (x) label, etc.
    """
    import re

    CHECKBOX_PATTERNS = [
        (re.compile(r"^[\[\(]([xXvV✓✗]?)[\]\)]$"), "checkbox"),
        (re.compile(r"^[□■☐☑✓✗○●◯]$"), "checkbox"),
        (re.compile(r"^\[[xXvV✓ ]?\]$"), "checkbox"),
    ]
    RADIO_PATTERNS = [
        (re.compile(r"^[○●◉◎]$"), "radio"),
        (re.compile(r"^\([xXvV ]?\)$"), "radio"),
    ]

    elements = []
    for w in words:
        text = w["text"].strip()
        matched_type = None
        for pat, etype in CHECKBOX_PATTERNS + RADIO_PATTERNS:
            if pat.match(text):
                matched_type = etype
                break

        if not matched_type:
            continue

        # Determine checked state from the symbol itself
        checked = bool(re.search(r"[xXvV✓✗■●◉]", text))
        cx, cy = _bbox_center(w["x"], w["y"], w["w"], w["h"])
        label, side = _find_nearest_text(cx, cy, words, max_distance=300)

        elements.append(FormElement(
            type=matched_type,
            checked=checked,
            label=label,
            label_side=side,
            value="",
            x=w["x"], y=w["y"], w=w["w"], h=w["h"],
            page=page,
            confidence=0.85,
        ))

    return elements


# ── public API ────────────────────────────────────────────────────────────────

def extract_form_elements(
    image_or_path: Union[str, Path, Any],
    lang: str = "eng",
    page: int = 1,
) -> PageElements:
    """
    Detect all form elements (checkboxes, radio buttons) on a single image.

    Args:
        image_or_path: PIL Image, file path string, or Path.
        lang: Tesseract language code.
        page: 1-based page number for labelling results.

    Returns:
        PageElements with detected elements and word boxes.
    """
    if not _PIL_AVAILABLE:
        logger.warning("PIL not available — cannot extract form elements")
        return PageElements(page=page, width=0, height=0)

    # Load image
    if isinstance(image_or_path, (str, Path)):
        try:
            img = Image.open(str(image_or_path)).convert("RGB")
        except Exception as exc:
            logger.error(f"Failed to open image {image_or_path}: {exc}")
            return PageElements(page=page, width=0, height=0)
    else:
        img = image_or_path.convert("RGB") if hasattr(image_or_path, "convert") else image_or_path

    width, height = img.size

    # Get word bounding boxes from Tesseract
    words = _get_word_boxes(img, lang=lang)

    # Detect form elements (contour-based with text-hint fallback)
    elements = _detect_checkboxes_by_contour(img, page=page, words=words)

    # Deduplicate elements that are very close to each other
    deduped: List[FormElement] = []
    for elem in elements:
        cx, cy = _bbox_center(elem.x, elem.y, elem.w, elem.h)
        too_close = any(
            _distance(cx, cy, *_bbox_center(e.x, e.y, e.w, e.h)) < 15
            for e in deduped
        )
        if not too_close:
            deduped.append(elem)

    return PageElements(page=page, width=width, height=height, elements=deduped, words=words)


def extract_form_elements_from_pdf(
    pdf_bytes: bytes,
    lang: str = "eng",
    dpi: int = 150,
) -> List[PageElements]:
    """
    Run form element extraction on every page of a PDF.

    Args:
        pdf_bytes: Raw PDF content.
        lang: Tesseract language code.
        dpi: Resolution for PDF→image conversion (higher = more accurate, slower).

    Returns:
        List of PageElements, one per page.
    """
    try:
        from pdf2image import convert_from_bytes

        # Locate poppler
        from ..ocr.engine import _POPPLER_PATH
        images = convert_from_bytes(
            pdf_bytes,
            dpi=dpi,
            fmt="png",
            poppler_path=_POPPLER_PATH,
        )
    except Exception as exc:
        logger.warning(f"PDF-to-image conversion failed: {exc}")
        return []

    results = []
    for page_num, img in enumerate(images, start=1):
        page_elements = extract_form_elements(img, lang=lang, page=page_num)
        results.append(page_elements)

    return results


def extract_form_elements_from_bytes(
    file_bytes: bytes,
    mime_type: str,
    lang: str = "eng",
) -> List[PageElements]:
    """
    Dispatch to the correct extractor based on MIME type.

    Handles PDF and image files.  Returns an empty list for unsupported types.
    """
    if mime_type == "application/pdf":
        return extract_form_elements_from_pdf(file_bytes, lang=lang)

    if mime_type.startswith("image/"):
        if not _PIL_AVAILABLE:
            return []
        try:
            img = Image.open(io.BytesIO(file_bytes))
            page = extract_form_elements(img, lang=lang, page=1)
            return [page]
        except Exception as exc:
            logger.warning(f"Image form element extraction failed: {exc}")
            return []

    return []
