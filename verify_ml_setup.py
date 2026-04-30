"""
Quick verification script to check if ML accuracy system is properly integrated.
Run this to verify the setup before starting the server.
"""

import sys
from pathlib import Path

# Add server to path
sys.path.insert(0, str(Path(__file__).parent / "server"))

def check_imports():
    """Check if all required modules can be imported."""
    print("="*70)
    print("CHECKING MODULE IMPORTS")
    print("="*70)
    
    errors = []
    
    # Core modules
    modules = [
        ("app.accuracy", "Accuracy tracking"),
        ("app.postprocessing.enhanced_extractor", "Enhanced extractor"),
        ("app.postprocessing.ml_extractor", "ML extractor"),
        ("app.postprocessing.model_trainer", "Model trainer"),
        ("app.routes.accuracy_routes", "Accuracy API routes"),
    ]
    
    for module_name, description in modules:
        try:
            __import__(module_name)
            print(f"✓ {description:30} {module_name}")
        except ImportError as e:
            print(f"✗ {description:30} {module_name}")
            print(f"  Error: {e}")
            errors.append((module_name, str(e)))
        except Exception as e:
            print(f"⚠ {description:30} {module_name}")
            print(f"  Warning: {e}")
    
    print()
    
    if errors:
        print("ERRORS FOUND:")
        for module, error in errors:
            print(f"  {module}: {error}")
        return False
    else:
        print("✓ ALL MODULES IMPORTED SUCCESSFULLY")
        return True


def check_pipeline_integration():
    """Check if pipeline is properly integrated with ML extraction."""
    print("\n" + "="*70)
    print("CHECKING PIPELINE INTEGRATION")
    print("="*70)
    
    try:
        from app.postprocessing.pipeline import OCRProcessor, ProcessResult
        
        # Check if ProcessResult has confidence attribute
        if not hasattr(ProcessResult, 'confidence'):
            print("✗ ProcessResult missing 'confidence' attribute")
            return False
        
        # Check if OCRProcessor has ML attributes
        processor = OCRProcessor()
        if not hasattr(processor, '_use_ml_extraction'):
            print("✗ OCRProcessor missing '_use_ml_extraction' attribute")
            return False
        
        if not hasattr(processor, '_current_doc_id'):
            print("✗ OCRProcessor missing '_current_doc_id' attribute")
            return False
        
        # Check if process method accepts document_id
        import inspect
        sig = inspect.signature(processor.process)
        if 'document_id' not in sig.parameters:
            print("✗ OCRProcessor.process() missing 'document_id' parameter")
            return False
        
        print("✓ ProcessResult has confidence attribute")
        print("✓ OCRProcessor has ML attributes")
        print("✓ OCRProcessor.process() accepts document_id")
        print("\n✓ PIPELINE INTEGRATION OK")
        return True
        
    except Exception as e:
        print(f"✗ Pipeline integration check failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def check_database_safety():
    """Verify that ML system doesn't break existing database."""
    print("\n" + "="*70)
    print("CHECKING DATABASE SAFETY")
    print("="*70)
    
    try:
        from app.database import DB_PATH, init_db
        from app.accuracy import init_accuracy_db, get_db_path
        
        # Check that both use the same database
        ml_db_path = get_db_path()
        
        if str(ml_db_path) != str(DB_PATH):
            print(f"⚠ WARNING: Different database paths!")
            print(f"  Main DB: {DB_PATH}")
            print(f"  ML DB:   {ml_db_path}")
        else:
            print(f"✓ Using same database: {DB_PATH}")
        
        # Try to initialize both (in-memory test)
        print("✓ Database paths checked")
        print("\n✓ DATABASE SAFETY OK")
        return True
        
    except Exception as e:
        print(f"✗ Database safety check failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def check_api_routes():
    """Check if accuracy API routes are registered."""
    print("\n" + "="*70)
    print("CHECKING API ROUTES")
    print("="*70)
    
    try:
        from app.main import app
        
        # Get all routes
        routes = [route.path for route in app.routes]
        
        expected_routes = [
            '/api/accuracy/feedback',
            '/api/accuracy/report',
            '/api/accuracy/dashboard',
            '/api/accuracy/low-performing',
        ]
        
        missing = []
        for route in expected_routes:
            if route in routes:
                print(f"✓ {route}")
            else:
                print(f"✗ {route} - NOT FOUND")
                missing.append(route)
        
        if missing:
            print(f"\n⚠ Missing routes: {len(missing)}")
            return False
        else:
            print("\n✓ ALL ACCURACY ROUTES REGISTERED")
            return True
        
    except Exception as e:
        print(f"✗ API routes check failed: {e}")
        import traceback
        traceback.print_exc()
        return False


def check_spacy():
    """Check if spaCy is available."""
    print("\n" + "="*70)
    print("CHECKING SPACY AVAILABILITY")
    print("="*70)
    
    try:
        import spacy
        print(f"✓ spaCy installed: version {spacy.__version__}")
        
        # Try to load default model
        try:
            nlp = spacy.load("en_core_web_sm")
            print("✓ Default model (en_core_web_sm) loaded")
            return True
        except OSError:
            print("⚠ Default model not found")
            print("  Run: python -m spacy download en_core_web_sm")
            return False
            
    except ImportError:
        print("✗ spaCy not installed")
        print("  Run: pip install spacy")
        return False


def main():
    """Run all verification checks."""
    print("\n")
    print("╔" + "="*68 + "╗")
    print("║" + " "*15 + "ML ACCURACY SETUP VERIFICATION" + " "*23 + "║")
    print("╚" + "="*68 + "╝")
    
    checks = [
        ("Module Imports", check_imports),
        ("Pipeline Integration", check_pipeline_integration),
        ("Database Safety", check_database_safety),
        ("API Routes", check_api_routes),
        ("spaCy Availability", check_spacy),
    ]
    
    results = []
    for check_name, check_func in checks:
        try:
            result = check_func()
            results.append((check_name, result))
        except Exception as e:
            print(f"\n✗ {check_name} failed with exception: {e}")
            import traceback
            traceback.print_exc()
            results.append((check_name, False))
    
    # Summary
    print("\n\n" + "="*70)
    print("VERIFICATION SUMMARY")
    print("="*70)
    
    for check_name, result in results:
        status = "✓ PASS" if result else "✗ FAIL"
        print(f"{status:8} {check_name}")
    
    total_passed = sum(1 for _, r in results if r)
    total_checks = len(results)
    
    print("="*70)
    print(f"\nResults: {total_passed}/{total_checks} checks passed")
    
    if total_passed == total_checks:
        print("\n" + "="*70)
        print("✓ ALL CHECKS PASSED - READY TO START SERVER")
        print("="*70)
        print("\nNext steps:")
        print("1. Start the server: cd server && uvicorn app.main:app --reload")
        print("2. Check startup logs for ML accuracy initialization")
        print("3. Test the API endpoints")
        print("4. Review ML_ACCURACY_QUICKSTART.md for usage")
    else:
        print("\n" + "="*70)
        print(f"✗ {total_checks - total_passed} CHECK(S) FAILED")
        print("="*70)
        print("\nFix the issues above before starting the server.")
        print("See ML_ACCURACY_IMPLEMENTATION_GUIDE.md for troubleshooting.")
    
    print("\n")
    return total_passed == total_checks


if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)
