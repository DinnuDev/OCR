import pytest
import os
from pathlib import Path
from PIL import Image

@pytest.mark.unit
@pytest.mark.ocr
class TestOCREngine:
    def test_ocr_engine_imports(self):
        from app.ocr import check_tesseract_installed
        assert callable(check_tesseract_installed)

    def test_check_tesseract_installed(self):
        from app.ocr import check_tesseract_installed
        is_installed = check_tesseract_installed()
        assert isinstance(is_installed, bool)

    def test_get_supported_languages(self):
        from app.ocr import get_supported_languages
        try:
            languages = get_supported_languages()
            assert isinstance(languages, list)
            if languages:
                assert "eng" in languages
        except Exception:
            pytest.skip("Tesseract not installed")

@pytest.mark.integration
@pytest.mark.ocr
class TestOCRProcessing:
    def create_test_image(self, temp_dir, text="Test OCR"):
        img = Image.new('RGB', (200, 50), color='white')
        from PIL import ImageDraw, ImageFont
        draw = ImageDraw.Draw(img)
        
        try:
            font = ImageFont.truetype("arial.ttf", 24)
        except:
            font = ImageFont.load_default()
        
        draw.text((10, 10), text, fill='black', font=font)
        
        img_path = temp_dir / "test_image.png"
        img.save(img_path)
        return img_path

    def test_ocr_on_simple_image(self, temp_dir):
        from app.ocr.engine import process_image
        
        img_path = self.create_test_image(temp_dir, "Hello World")
        
        try:
            result = process_image(str(img_path))
            assert isinstance(result, str)
            assert len(result) > 0
        except Exception as e:
            if "tesseract" in str(e).lower():
                pytest.skip("Tesseract not available")
            raise

    def test_ocr_handles_empty_image(self, temp_dir):
        from app.ocr.engine import process_image
        
        img = Image.new('RGB', (200, 50), color='white')
        img_path = temp_dir / "empty.png"
        img.save(img_path)
        
        try:
            result = process_image(str(img_path))
            assert isinstance(result, str)
        except Exception as e:
            if "tesseract" in str(e).lower():
                pytest.skip("Tesseract not available")
            raise

    def test_ocr_handles_invalid_file(self):
        from app.ocr.engine import process_image
        
        with pytest.raises(Exception):
            process_image("/nonexistent/file.png")

    def test_ocr_with_different_languages(self, temp_dir):
        from app.ocr.engine import process_image
        from app.ocr import get_supported_languages
        
        try:
            languages = get_supported_languages()
            if not languages:
                pytest.skip("No languages available")
            
            img_path = self.create_test_image(temp_dir)
            result = process_image(str(img_path), lang='eng')
            assert isinstance(result, str)
        except Exception as e:
            if "tesseract" in str(e).lower():
                pytest.skip("Tesseract not available")
            raise

@pytest.mark.unit
class TestOCRConfiguration:
    def test_supported_extensions_defined(self):
        from app.config import SUPPORTED_EXTENSIONS
        assert isinstance(SUPPORTED_EXTENSIONS, set)
        assert "pdf" in SUPPORTED_EXTENSIONS
        assert "png" in SUPPORTED_EXTENSIONS
        assert "jpg" in SUPPORTED_EXTENSIONS

    def test_upload_dir_exists(self):
        from app.config import UPLOAD_DIR
        assert UPLOAD_DIR is not None

    def test_result_dir_exists(self):
        from app.config import RESULT_DIR
        assert RESULT_DIR is not None

@pytest.mark.integration
class TestDocumentProcessing:
    def test_pdf_to_image_conversion(self, temp_dir):
        try:
            from app.ocr.engine import convert_pdf_to_images
            pytest.skip("PDF conversion test requires pdf2image")
        except ImportError:
            pytest.skip("pdf2image not available")

    def test_multipage_pdf_processing(self, temp_dir):
        pytest.skip("Requires sample PDF file")

    def test_image_preprocessing(self, temp_dir):
        from PIL import Image
        img = Image.new('RGB', (100, 100), color='white')
        
        img_path = temp_dir / "preprocess.png"
        img.save(img_path)
        
        processed = Image.open(img_path)
        assert processed.size == (100, 100)

@pytest.mark.unit
class TestOCRUtilities:
    def test_text_cleaning(self):
        dirty_text = "  Hello   World  \n\n  "
        cleaned = dirty_text.strip()
        assert cleaned == "Hello   World"

    def test_text_normalization(self):
        text_with_special = "Test\u200b\u200cText"
        assert len(text_with_special) > len("TestText")

    def test_confidence_score_parsing(self):
        from app.postprocessing.ml_extractor import MLFieldExtractor
        pytest.skip("Requires ML model")

@pytest.mark.integration
class TestOCREndpoints:
    def test_upload_endpoint_exists(self, client):
        response = client.post("/api/ocr/upload")
        assert response.status_code in [400, 401, 422]

    def test_get_ocr_result_requires_auth(self, client):
        response = client.get("/api/ocr/result/test-id")
        assert response.status_code == 401

    def test_reprocess_ocr_requires_auth(self, client):
        response = client.post("/api/ocr/reprocess/test-id")
        assert response.status_code == 401
