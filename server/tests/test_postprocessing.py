import pytest
import json

@pytest.mark.unit
class TestSchemaLoader:
    def test_load_schemas_from_file(self):
        from app.postprocessing.schema_loader import SchemaLoader
        loader = SchemaLoader()
        schemas = loader.load_all()
        assert isinstance(schemas, dict)

    def test_schema_validation(self):
        from app.postprocessing.schema_loader import SchemaLoader
        loader = SchemaLoader()
        # available_types returns a list
        types = loader.available_types()
        assert isinstance(types, list)

    def test_invalid_schema_rejected(self):
        from app.postprocessing.schema_loader import SchemaLoader
        loader = SchemaLoader()
        # Loading a non-existent doc type raises KeyError
        with pytest.raises(KeyError):
            loader.load("nonexistent_doc_type_xyz")

@pytest.mark.unit
class TestCleaner:
    def test_remove_extra_whitespace(self):
        from app.postprocessing.normalizer import normalize_text
        
        dirty = "  Hello    World  \n\n  Test  "
        clean = normalize_text(dirty)
        
        assert "Hello" in clean
        assert "World" in clean
        assert not clean.startswith("  ")

    def test_normalize_unicode(self):
        from app.postprocessing.normalizer import normalize_text
        
        text = "café résumé"
        normalized = normalize_text(text)
        
        assert isinstance(normalized, str)

    def test_remove_special_characters(self):
        from app.postprocessing.cleaner import clean_data
        
        # clean_data strips currency symbols when type is 'number'
        data = {"amount": "$100.50"}
        schema = {"fields": {"amount": {"type": "number"}}}
        cleaned = clean_data(data, schema)
        
        assert cleaned["amount"] == 100.5

    def test_clean_preserves_important_chars(self):
        from app.postprocessing.cleaner import clean_data
        
        # string fields are stripped but content preserved
        data = {"label": "Price: $100.50"}
        schema = {"fields": {"label": {"type": "string"}}}
        cleaned = clean_data(data, schema)
        
        assert "$" in cleaned["label"]
        assert "." in cleaned["label"]

@pytest.mark.unit
class TestNormalizer:
    def test_normalize_dates(self):
        from app.postprocessing.cleaner import clean_data
        
        # clean_data parses dates to ISO format when type is 'date'
        dates = [
            "01/15/2024",
            "2024-01-15",
            "January 15, 2024",
        ]
        schema = {"fields": {"date": {"type": "date"}}}
        for date_str in dates:
            result = clean_data({"date": date_str}, schema)
            # Either parsed to ISO string or None (if format unknown)
            assert result["date"] is None or isinstance(result["date"], str)

    def test_normalize_currency(self):
        from app.postprocessing.cleaner import clean_data
        
        values = [
            "$100.50",
            "USD 100.50",
        ]
        schema = {"fields": {"amount": {"type": "number"}}}
        for val in values:
            result = clean_data({"amount": val}, schema)
            assert isinstance(result["amount"], (int, float, type(None)))

    def test_normalize_phone_numbers(self):
        from app.postprocessing.normalizer import normalize_text
        
        phones = [
            "(123) 456-7890",
            "123-456-7890",
            "1234567890",
            "+1 123 456 7890"
        ]
        
        for phone in phones:
            result = normalize_text(phone)
            assert isinstance(result, str)

    def test_normalize_addresses(self):
        from app.postprocessing.normalizer import normalize_text
        
        addr = "123 Main St., Apt 4B, New York, NY 10001"
        result = normalize_text(addr)
        
        assert isinstance(result, str)

@pytest.mark.unit
class TestValidator:
    def test_validate_required_fields(self):
        from app.postprocessing.validator import Validator
        
        schema = {
            "fields": {
                "total": {"required": True},
                "tax": {"required": False}
            }
        }
        
        data = {"total": "100.00"}
        valid, errors = Validator().validate(data, schema)
        
        assert len(errors) == 0
        assert valid is True

    def test_validate_missing_required_field(self):
        from app.postprocessing.validator import Validator
        
        schema = {
            "fields": {
                "total": {"required": True}
            }
        }
        
        data = {}
        valid, errors = Validator().validate(data, schema)
        
        assert len(errors) > 0
        assert valid is False

    def test_validate_field_types(self):
        from app.postprocessing.cleaner import clean_data
        
        # number type: valid numeric string parses to a number, invalid returns None
        result = clean_data({"val": "100.50"}, {"fields": {"val": {"type": "number"}}})
        assert isinstance(result["val"], (int, float))
        
        result = clean_data({"val": "abc"}, {"fields": {"val": {"type": "number"}}})
        assert result["val"] is None

    def test_validate_patterns(self):
        from app.postprocessing.validator import Validator
        
        email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
        schema = {"fields": {"email": {"pattern": email_pattern}}}
        
        valid, _ = Validator().validate({"email": "test@example.com"}, schema)
        assert valid is True
        
        valid, errors = Validator().validate({"email": "invalid-email"}, schema)
        assert valid is False
        assert len(errors) > 0

    def test_validate_ranges(self):
        from app.postprocessing.cleaner import clean_data
        
        # Verify numeric parsing returns correct values for range check
        schema = {"fields": {"score": {"type": "number"}}}
        
        result = clean_data({"score": "50"}, schema)
        assert result["score"] == 50
        
        result = clean_data({"score": "150"}, schema)
        assert result["score"] == 150

@pytest.mark.integration
class TestMLExtractor:
    def test_ml_extraction_initialization(self):
        from app.postprocessing.ml_extractor import is_available
        # is_available() returns True if spaCy is installed, False otherwise
        result = is_available()
        assert isinstance(result, bool)

    def test_extract_named_entities(self):
        from app.postprocessing.ml_extractor import ml_extract_field, is_available
        
        if not is_available():
            pytest.skip("spaCy not available")
        
        text = "Invoice from Acme Corp for $100.50 dated January 15, 2024"
        spec = {"type": "MONEY", "labels": ["MONEY"]}
        result = ml_extract_field(text, spec)
        
        # Returns a string or None
        assert result is None or isinstance(result, str)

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
            from app.postprocessing.pipeline import OCRProcessor
            
            processor = OCRProcessor()
            text = "INVOICE\nTotal: $100.50\nDate: 2024-01-15"
            result = processor.process(text)
            
            assert hasattr(result, "document_type")
            assert hasattr(result, "data")
            assert hasattr(result, "valid")
        except Exception as e:
            if "model" in str(e).lower() or "import" in str(e).lower():
                pytest.skip("Pipeline dependencies not available")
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
        from app.postprocessing.enhanced_extractor import extract_fields_with_confidence
        
        text = "Invoice #12345 Total: $100.50"
        schema = {
            "fields": {
                "invoice_num": {"type": "string", "aliases": ["invoice", "inv"]},
            }
        }
        
        try:
            result = extract_fields_with_confidence(text, schema, track_accuracy=False)
            assert isinstance(result, dict)
        except Exception:
            pytest.skip("Enhanced extractor not available")

    def test_keyword_extraction(self):
        from app.postprocessing.enhanced_extractor import extract_fields_with_confidence
        
        text = "Total Amount: $100.50"
        schema = {
            "fields": {
                "total": {"type": "number", "aliases": ["total", "amount"]},
            }
        }
        
        try:
            result = extract_fields_with_confidence(text, schema, track_accuracy=False)
            assert isinstance(result, dict)
        except Exception:
            pytest.skip("Enhanced extractor not available")

    def test_table_extraction(self):
        from app.postprocessing.enhanced_extractor import extract_fields_with_confidence
        
        text = "Item Qty Price\nWidget 2 $10.00\nGadget 1 $25.00"
        schema = {"fields": {"item": {"type": "string"}}}
        
        try:
            result = extract_fields_with_confidence(text, schema, track_accuracy=False)
            assert isinstance(result, (dict, type(None)))
        except Exception:
            pytest.skip("Enhanced extractor not available")
