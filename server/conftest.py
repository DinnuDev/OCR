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
    db_path = temp_dir / "test.db"
    os.environ["OCR_DB_PATH"] = str(db_path)
    yield db_path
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
