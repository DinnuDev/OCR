"""
ML Accuracy System Setup and Testing Script

This script helps you:
1. Initialize the accuracy tracking database
2. Test the extraction system with sample data
3. Verify all components are working
4. Generate sample training data

Run this after implementing the ML accuracy system to verify everything works.
"""

import sys
from pathlib import Path

# Add server directory to path
sys.path.insert(0, str(Path(__file__).parent / "server"))

import json
from app.accuracy import (
    init_accuracy_db,
    track_extraction,
    record_user_correction,
    get_accuracy_report,
    get_low_accuracy_fields,
    generate_training_data,
)


def test_accuracy_tracking():
    """Test the accuracy tracking system."""
    print("\n" + "="*70)
    print("TESTING ACCURACY TRACKING SYSTEM")
    print("="*70)
    
    # Initialize database
    print("\n1. Initializing accuracy database...")
    try:
        init_accuracy_db()
        print("   ✓ Database initialized successfully")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    # Test tracking an extraction
    print("\n2. Testing extraction tracking...")
    try:
        extraction_id = track_extraction(
            document_id="test-doc-001",
            document_type="invoice",
            field_name="invoice_number",
            extracted_value="INV-12345",
            confidence_score=0.92,
            extraction_method="ensemble_regex+ml_ner",
            raw_text_snippet="Invoice Number: INV-12345 Date: 2024-04-30",
        )
        print(f"   ✓ Tracked extraction: {extraction_id}")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    # Test recording a user correction
    print("\n3. Testing user correction recording...")
    try:
        record_user_correction(
            document_id="test-doc-001",
            document_type="invoice",
            field_name="invoice_number",
            extracted_value="INV-12345",
            corrected_value="INV-12345",  # Correct
            extraction_method="ensemble",
        )
        
        record_user_correction(
            document_id="test-doc-002",
            document_type="invoice",
            field_name="total_amount",
            extracted_value="$150.00",
            corrected_value="$1,150.00",  # Incorrect extraction
            extraction_method="ml_ner",
        )
        print("   ✓ Recorded user corrections")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    # Test getting accuracy report
    print("\n4. Testing accuracy report...")
    try:
        report = get_accuracy_report(document_type="invoice")
        print(f"   ✓ Retrieved report: {len(report)} metrics")
        if report:
            print("\n   Sample metric:")
            print(f"   - Document Type: {report[0]['document_type']}")
            print(f"   - Field: {report[0]['field_name']}")
            print(f"   - Accuracy: {report[0]['accuracy']:.1f}%")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    print("\n" + "="*70)
    print("✓ ALL TESTS PASSED")
    print("="*70)
    return True


def test_enhanced_extraction():
    """Test the enhanced extraction system."""
    print("\n" + "="*70)
    print("TESTING ENHANCED EXTRACTION")
    print("="*70)
    
    try:
        from app.postprocessing.enhanced_extractor import (
            extract_fields_with_confidence,
            ensemble_extract_field,
        )
        print("   ✓ Enhanced extractor imported successfully")
    except Exception as e:
        print(f"   ✗ Import error: {e}")
        return False
    
    # Sample OCR text
    sample_text = """
    INVOICE
    
    Invoice Number: INV-2024-001
    Date: April 30, 2026
    
    Total Amount: $1,250.00
    Payment Terms: Net 30
    """
    
    # Sample schema
    sample_schema = {
        "fields": {
            "invoice_number": {
                "name": "invoice_number",
                "aliases": ["Invoice Number", "Invoice #", "Inv No"],
                "entity_type": "CARDINAL",
            },
            "date": {
                "name": "date",
                "aliases": ["Date", "Invoice Date", "Issued"],
                "entity_type": "DATE",
            },
            "total": {
                "name": "total",
                "aliases": ["Total Amount", "Total", "Amount Due"],
                "entity_type": "MONEY",
            }
        }
    }
    
    print("\n1. Testing ensemble extraction...")
    try:
        result = ensemble_extract_field(
            text=sample_text,
            field_spec=sample_schema["fields"]["invoice_number"],
            field_name="invoice_number",
            document_type="invoice",
        )
        print(f"   ✓ Extracted value: {result.value}")
        print(f"   ✓ Confidence: {result.confidence:.2f}")
        print(f"   ✓ Method: {result.method}")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    print("\n2. Testing full field extraction with confidence...")
    try:
        data, metadata = extract_fields_with_confidence(
            text=sample_text,
            schema=sample_schema,
            document_type="invoice",
            document_id="test-ensemble-001",
            track_accuracy=False,  # Don't track test data
        )
        
        print("   ✓ Extraction results:")
        for field_name, value in data.items():
            meta = metadata[field_name]
            print(f"     - {field_name}: {value}")
            print(f"       Confidence: {meta['confidence']:.2f}, Method: {meta['method']}")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    print("\n" + "="*70)
    print("✓ ENHANCED EXTRACTION TESTS PASSED")
    print("="*70)
    return True


def test_ml_extractor():
    """Test the ML extractor with confidence scoring."""
    print("\n" + "="*70)
    print("TESTING ML NER EXTRACTOR")
    print("="*70)
    
    try:
        from app.postprocessing.ml_extractor import (
            is_available,
            ml_extract_field_with_confidence,
        )
        
        if not is_available():
            print("   ✗ spaCy model not available")
            print("   Run: python -m spacy download en_core_web_sm")
            return False
        
        print("   ✓ spaCy model loaded")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    # Sample text
    sample_text = "Invoice Number: INV-2024-12345 dated April 30, 2026 for John Smith"
    sample_spec = {
        "name": "invoice_number",
        "aliases": ["Invoice Number", "Invoice #"],
        "entity_type": "CARDINAL",
    }
    
    print("\n1. Testing ML extraction with confidence...")
    try:
        value, confidence = ml_extract_field_with_confidence(sample_text, sample_spec)
        if value:
            print(f"   ✓ Extracted: {value}")
            print(f"   ✓ Confidence: {confidence:.2f}")
        else:
            print("   ! No value extracted (this may be expected for test data)")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    print("\n" + "="*70)
    print("✓ ML EXTRACTOR TESTS PASSED")
    print("="*70)
    return True


def generate_sample_training_data():
    """Generate sample training data for testing."""
    print("\n" + "="*70)
    print("GENERATING SAMPLE TRAINING DATA")
    print("="*70)
    
    # Create sample corrections
    print("\n1. Creating sample corrections...")
    
    samples = [
        {
            "doc_id": "train-001",
            "doc_type": "invoice",
            "field": "invoice_number",
            "extracted": "INV-001",
            "correct": "INV-001",
            "method": "regex",
        },
        {
            "doc_id": "train-002",
            "doc_type": "invoice",
            "field": "invoice_number",
            "extracted": "INV-002",
            "correct": "INV-002",
            "method": "ml_ner",
        },
        {
            "doc_id": "train-003",
            "doc_type": "invoice",
            "field": "total_amount",
            "extracted": "$500.00",
            "correct": "$500.00",
            "method": "ensemble",
        },
    ]
    
    for sample in samples:
        record_user_correction(
            document_id=sample["doc_id"],
            document_type=sample["doc_type"],
            field_name=sample["field"],
            extracted_value=sample["extracted"],
            corrected_value=sample["correct"],
            extraction_method=sample["method"],
        )
    
    print(f"   ✓ Created {len(samples)} sample corrections")
    
    print("\n2. Generating training data...")
    try:
        training_data = generate_training_data(
            document_type="invoice",
            min_confidence=0.5,  # Low threshold for testing
        )
        print(f"   ✓ Generated {len(training_data)} training examples")
        
        if training_data:
            print("\n   Sample training example:")
            example = training_data[0]
            print(f"   - Text: {example['text'][:60]}...")
            print(f"   - Entities: {example['entities']}")
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    print("\n" + "="*70)
    print("✓ SAMPLE DATA GENERATED")
    print("="*70)
    return True


def check_model_trainer():
    """Check if model trainer is working."""
    print("\n" + "="*70)
    print("CHECKING MODEL TRAINER")
    print("="*70)
    
    try:
        from app.postprocessing.model_trainer import ModelTrainer
        print("   ✓ ModelTrainer imported successfully")
        
        # Try to create a trainer instance
        trainer = ModelTrainer()
        print("   ✓ ModelTrainer instance created")
        
        print("\n   Note: Actual training requires sufficient data")
        print("   Use generate_sample_training_data() to create test data")
        
    except ImportError as e:
        print(f"   ✗ Import error: {e}")
        print("   Make sure spaCy is installed: pip install spacy")
        return False
    except Exception as e:
        print(f"   ✗ Error: {e}")
        return False
    
    print("\n" + "="*70)
    print("✓ MODEL TRAINER CHECK PASSED")
    print("="*70)
    return True


def run_all_tests():
    """Run all tests."""
    print("\n")
    print("╔" + "="*68 + "╗")
    print("║" + " "*15 + "ML ACCURACY SYSTEM TEST SUITE" + " "*24 + "║")
    print("╚" + "="*68 + "╝")
    
    tests = [
        ("Accuracy Tracking", test_accuracy_tracking),
        ("Enhanced Extraction", test_enhanced_extraction),
        ("ML Extractor", test_ml_extractor),
        ("Model Trainer", check_model_trainer),
        ("Sample Data Generation", generate_sample_training_data),
    ]
    
    results = []
    for test_name, test_func in tests:
        try:
            result = test_func()
            results.append((test_name, result))
        except Exception as e:
            print(f"\n✗ {test_name} failed with exception: {e}")
            results.append((test_name, False))
    
    # Summary
    print("\n\n" + "="*70)
    print("TEST SUMMARY")
    print("="*70)
    
    for test_name, result in results:
        status = "✓ PASS" if result else "✗ FAIL"
        print(f"{status:8} {test_name}")
    
    total_passed = sum(1 for _, r in results if r)
    total_tests = len(results)
    
    print("="*70)
    print(f"\nResults: {total_passed}/{total_tests} tests passed")
    
    if total_passed == total_tests:
        print("\n✓ ALL SYSTEMS OPERATIONAL")
    else:
        print(f"\n✗ {total_tests - total_passed} test(s) failed")
        print("\nTroubleshooting:")
        print("1. Make sure you've installed all dependencies: pip install -r requirements.txt")
        print("2. Download spaCy model: python -m spacy download en_core_web_sm")
        print("3. Check that the database is initialized: python -c 'from app.accuracy import init_accuracy_db; init_accuracy_db()'")
    
    print("\n")


if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="ML Accuracy System Test Suite")
    parser.add_argument(
        '--test',
        choices=['all', 'tracking', 'extraction', 'ml', 'trainer', 'data'],
        default='all',
        help='Which test to run'
    )
    
    args = parser.parse_args()
    
    if args.test == 'all':
        run_all_tests()
    elif args.test == 'tracking':
        test_accuracy_tracking()
    elif args.test == 'extraction':
        test_enhanced_extraction()
    elif args.test == 'ml':
        test_ml_extractor()
    elif args.test == 'trainer':
        check_model_trainer()
    elif args.test == 'data':
        generate_sample_training_data()
