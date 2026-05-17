# OCR Engine - Test Suite

This directory contains comprehensive unit and integration tests for the OCR Engine application.

## Frontend Tests (Client)

### Setup
```bash
cd client
npm install
```

### Running Tests
```bash
npm test                 # Run tests in watch mode
npm run test:ui         # Run tests with UI
npm run test:coverage   # Run tests with coverage report
```

### Test Structure
- `src/tests/services/` - Service layer tests (API calls, data fetching)
- `src/tests/components/` - React component tests
- `src/tests/contexts/` - Context and hook tests
- `src/tests/setup.js` - Test configuration and mocks

### Coverage
Tests cover:
- Authentication flows (login, register, MFA)
- User management (CRUD operations)
- Document operations (upload, OCR, extraction)
- Context providers (Auth, RBAC, Theme)
- Edge cases (network errors, validation, race conditions)

## Backend Tests (Server)

### Setup
```bash
cd server
pip install -r requirements.txt
```

### Running Tests
```bash
pytest                              # Run all tests
pytest -v                          # Verbose output
pytest --cov=app                   # With coverage
pytest -m unit                     # Unit tests only
pytest -m integration              # Integration tests only
pytest -m auth                     # Auth tests only
pytest tests/test_auth.py          # Specific file
```

### Test Structure
- `tests/test_auth.py` - Authentication and JWT tests
- `tests/test_auth_routes.py` - Auth API endpoint tests
- `tests/test_admin_routes.py` - Admin API tests
- `tests/test_document_routes.py` - Document processing tests
- `tests/test_crypto.py` - Encryption/decryption tests
- `tests/test_ocr.py` - OCR engine tests
- `conftest.py` - Pytest fixtures and configuration

### Test Markers
- `@pytest.mark.unit` - Fast isolated unit tests
- `@pytest.mark.integration` - Integration tests with database
- `@pytest.mark.auth` - Authentication related tests
- `@pytest.mark.admin` - Admin functionality tests
- `@pytest.mark.ocr` - OCR processing tests

### Coverage
Tests cover:
- Password hashing and verification
- JWT token creation and validation
- TOTP MFA setup and verification
- User CRUD operations
- Document upload and processing
- OCR text extraction
- Post-processing and field extraction
- Encryption and session key exchange
- Edge cases (invalid inputs, race conditions, security)

## Best Practices

### Frontend
- Use React Testing Library for component tests
- Mock external dependencies (fetch, localStorage)
- Test user interactions, not implementation details
- Cover error states and loading states
- Test accessibility

### Backend
- Use pytest fixtures for test data
- Mock external services (Tesseract, file system)
- Test both success and failure paths
- Use temporary databases for isolation
- Test security vulnerabilities (SQL injection, XSS)
- Verify proper error handling

## Continuous Integration

Tests run automatically on:
- Pre-commit hooks
- Pull requests
- Main branch pushes

Minimum coverage requirement: 80%
