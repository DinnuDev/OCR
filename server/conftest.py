import pytest
import tempfile
import os
from pathlib import Path
from fastapi.testclient import TestClient

@pytest.fixture
def temp_dir():
    with tempfile.TemporaryDirectory() as tmpdir:
        yield Path(tmpdir)

@pytest.fixture
def mock_db(temp_dir):
    import app.database as _db_module
    import app.config as _cfg_module
    db_path = temp_dir / "test.db"

    # Patch all path constants so the legacy data migration finds no JSON files.
    # database.py binds DATA_DIR locally (from .config import DATA_DIR) so we
    # must patch the name in the database module as well as in config.
    orig_db_path = _db_module.DB_PATH
    orig_db_data_dir = _db_module.DATA_DIR
    orig_cfg_data_dir = _cfg_module.DATA_DIR
    orig_metadata = _cfg_module.METADATA_FILE
    orig_result_dir = _cfg_module.RESULT_DIR
    orig_migrate = _db_module._migrate_legacy_data

    _db_module.DB_PATH = db_path
    _db_module.DATA_DIR = temp_dir
    _cfg_module.DATA_DIR = temp_dir
    _cfg_module.METADATA_FILE = temp_dir / "documents.json"
    _cfg_module.RESULT_DIR = temp_dir / "results"
    _db_module._migrate_legacy_data = lambda: None  # prevent legacy import in tests

    os.environ["OCR_DB_PATH"] = str(db_path)
    os.environ["SKIP_DEFAULT_ADMIN"] = "1"
    yield db_path

    _db_module.DB_PATH = orig_db_path
    _db_module.DATA_DIR = orig_db_data_dir
    _cfg_module.DATA_DIR = orig_cfg_data_dir
    _cfg_module.METADATA_FILE = orig_metadata
    _cfg_module.RESULT_DIR = orig_result_dir
    _db_module._migrate_legacy_data = orig_migrate
    del os.environ["OCR_DB_PATH"]
    os.environ.pop("SKIP_DEFAULT_ADMIN", None)
    if db_path.exists():
        db_path.unlink()

@pytest.fixture
def client(mock_db):
    from app.main import app
    from app.database import init_db
    init_db()
    with TestClient(app) as test_client:
        yield test_client

@pytest.fixture
def auth_headers():
    def _make_headers(token):
        return {"Authorization": f"Bearer {token}"}
    return _make_headers

@pytest.fixture
def admin_user():
    return {
        "username": "admin",
        "password": "admin123",
        "roles": ["admin"],
        "is_active": True,
        "mfa_enabled": False
    }

@pytest.fixture
def regular_user():
    return {
        "username": "user1",
        "password": "password123",
        "roles": ["user"],
        "permissions": ["dashboard", "upload", "documents"],
        "is_active": True,
        "mfa_enabled": False
    }
