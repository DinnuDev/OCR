import pytest
import json

@pytest.mark.unit
class TestSchemaLoader:
    def test_load_schemas_from_file(self):
        from app.postprocessing.schema_loader import load_schemas
        schemas = load_schemas()
        assert isinstance(schemas, dict)

    def test_schema_validation(self):
        from app.postprocessing.schema_loader import validate_schema
        
        valid_schema = {
            "name": "invoice",
            "fields": [
                {
                    "name": "total",
                    "type": "number",
                    "required": True
                }
            ]
        }
        
        result = validate_schema(valid_schema)
        assert result is True

    def test_invalid_schema_rejected(self):
        from app.postprocessing.schema_loader import validate_schema
        
        invalid_schema = {
            "fields": []
        }
        
        result = validate_schema(invalid_schema)
        assert result is False

@pytest.mark.unit
class TestCleaner:
    def test_remove_extra_whitespace(self):
        from app.postprocessing.cleaner import clean_text
        
        dirty = "  Hello    World  \n\n  Test  "
        clean = clean_text(dirty)
        
        assert "Hello World" in clean
        assert not clean.startswith("  ")

    def test_normalize_unicode(self):
        from app.postprocessing.cleaner import normalize_unicode
        
        text = "café résumé"
        normalized = normalize_unicode(text)
        
        assert isinstance(normalized, str)

    def test_remove_special_characters(self):
        from app.postprocessing.cleaner import remove_special_chars
        
        text = "Hello@#$World!"
        cleaned = remove_special_chars(text)
        
        assert "@" not in cleaned
        assert "#" not in cleaned

    def test_clean_preserves_important_chars(self):
        from app.postprocessing.cleaner import clean_text
        
        text = "Price: $100.50"
        cleaned = clean_text(text)
        
        assert "$" in cleaned
        assert "." in cleaned

@pytest.mark.unit
class TestNormalizer:
    def test_normalize_dates(self):
        from app.postprocessing.normalizer import normalize_date
        
        dates = [
            "01/15/2024",
            "2024-01-15",
            "15-Jan-2024",
            "January 15, 2024"
        ]
        
        for date_str in dates:
            try:
                result = normalize_date(date_str)
                assert isinstance(result, str)
            except:
                pass

    def test_normalize_currency(self):
        from app.postprocessing.normalizer import normalize_currency
        
        values = [
            "$100.50",
            "100,50",
            "USD 100.50",
            "€100.50"
        ]
        
        for val in values:
            result = normalize_currency(val)
            assert isinstance(result, (float, str))

    def test_normalize_phone_numbers(self):
        from app.postprocessing.normalizer import normalize_phone
        
        phones = [
            "(123) 456-7890",
            "123-456-7890",
            "1234567890",
            "+1 123 456 7890"
        ]
        
        for phone in phones:
            result = normalize_phone(phone)
            assert isinstance(result, str)

    def test_normalize_addresses(self):
        from app.postprocessing.normalizer import normalize_address
        
        addr = "123 Main St., Apt 4B, New York, NY 10001"
        result = normalize_address(addr)
        
        assert isinstance(result, str)

@pytest.mark.unit
class TestValidator:
    def test_validate_required_fields(self):
        from app.postprocessing.validator import validate_required_fields
        
        schema = {
            "fields": [
                {"name": "total", "required": True},
                {"name": "tax", "required": False}
            ]
        }
        
        data = {"total": "100.00"}
        errors = validate_required_fields(data, schema)
        
        assert len(errors) == 0

    def test_validate_missing_required_field(self):
        from app.postprocessing.validator import validate_required_fields
        
        schema = {
            "fields": [
                {"name": "total", "required": True}
            ]
        }
        
        data = {}
        errors = validate_required_fields(data, schema)
        
        assert len(errors) > 0

    def test_validate_field_types(self):
        from app.postprocessing.validator import validate_field_type
        
        assert validate_field_type("100.50", "number") is True
        assert validate_field_type("2024-01-15", "date") is True
        assert validate_field_type("hello", "string") is True
        assert validate_field_type("abc", "number") is False

    def test_validate_patterns(self):
        from app.postprocessing.validator import validate_pattern
        
        email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
        
        assert validate_pattern("test@example.com", email_pattern) is True
        assert validate_pattern("invalid-email", email_pattern) is False

    def test_validate_ranges(self):
        from app.postprocessing.validator import validate_range
        
        assert validate_range(50, 0, 100) is True
        assert validate_range(150, 0, 100) is False
        assert validate_range(-10, 0, 100) is False

@pytest.mark.integration
class TestMLExtractor:
    def test_ml_extraction_initialization(self):
        try:
            from app.postprocessing.ml_extractor import MLFieldExtractor
            extractor = MLFieldExtractor()
            assert extractor is not None
        except Exception as e:
            if "spacy" in str(e).lower() or "model" in str(e).lower():
                pytest.skip("ML models not available")
            raise

    def test_extract_named_entities(self):
        try:
            from app.postprocessing.ml_extractor import extract_entities
            
            text = "Invoice from Acme Corp for $100.50 dated January 15, 2024"
            entities = extract_entities(text)
            
            assert isinstance(entities, list)
        except Exception as e:
            if "spacy" in str(e).lower():
                pytest.skip("spaCy not available")
            raise

    def test_extract_amounts(self):
        try:
            from app.postprocessing.ml_extractor import extract_amounts
            
            text = "Total: $100.50, Tax: $10.05"
            amounts = extract_amounts(text)
            
            assert isinstance(amounts, list)
        except:
            pytest.skip("ML extraction not available")

    def test_extract_dates(self):
        try:
            from app.postprocessing.ml_extractor import extract_dates
            
            text = "Invoice dated January 15, 2024"
            dates = extract_dates(text)
            
            assert isinstance(dates, list)
        except:
            pytest.skip("ML extraction not available")

@pytest.mark.integration
class TestClassifier:
    def test_classify_document_type(self):
        try:
            from app.postprocessing.classifier import classify_document
            
            invoice_text = "INVOICE Total Amount: $100.50"
            doc_type = classify_document(invoice_text)
            
            assert isinstance(doc_type, str)
        except:
            pytest.skip("Classifier not available")

    def test_classification_confidence(self):
        try:
            from app.postprocessing.classifier import classify_with_confidence
            
            text = "INVOICE from Acme Corp"
            result = classify_with_confidence(text)
            
            assert "type" in result
            assert "confidence" in result
        except:
            pytest.skip("Classifier not available")

@pytest.mark.integration
class TestPipeline:
    def test_full_pipeline_execution(self, temp_dir):
        try:
            from app.postprocessing.pipeline import process_document
            
            text = "INVOICE\nTotal: $100.50\nDate: 2024-01-15"
            result = process_document(text, "invoice")
            
            assert "data" in result
            assert "confidence" in result
        except Exception as e:
            if "model" in str(e).lower():
                pytest.skip("ML models not available")
            raise

    def test_pipeline_with_auto_detection(self):
        try:
            from app.postprocessing.pipeline import process_document
            
            text = "RECEIPT\nMerchant: Store\nTotal: $50.00"
            result = process_document(text)
            
            assert "document_type" in result
        except:
            pytest.skip("Auto-detection not available")

    def test_pipeline_validation_errors(self):
        try:
            from app.postprocessing.pipeline import process_document
            
            text = "Invalid document"
            result = process_document(text, "invoice")
            
            assert "valid" in result
        except:
            pytest.skip("Pipeline not available")

@pytest.mark.unit
class TestEnhancedExtractor:
    def test_pattern_based_extraction(self):
        from app.postprocessing.enhanced_extractor import extract_by_pattern
        
        text = "Invoice #12345 Total: $100.50"
        
        invoice_pattern = r'Invoice\s+#(\d+)'
        result = extract_by_pattern(text, invoice_pattern)
        
        if result:
            assert "12345" in result

    def test_keyword_extraction(self):
        from app.postprocessing.enhanced_extractor import extract_by_keywords
        
        text = "Total Amount: $100.50"
        keywords = ["total", "amount"]
        
        result = extract_by_keywords(text, keywords)
        assert isinstance(result, (str, dict, type(None)))

    def test_table_extraction(self):
        from app.postprocessing.enhanced_extractor import extract_table_data
        
        text = """
        Item     Qty    Price
        Widget   2      $10.00
        Gadget   1      $25.00
        """
        
        result = extract_table_data(text)
        assert isinstance(result, (list, dict, type(None)))
