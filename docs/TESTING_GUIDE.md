# Quick Test Reference

## Frontend Tests

### Run all tests
```bash
cd client
npm test
```

### Run specific test file
```bash
npm test authService.test.js
```

### Run tests matching pattern
```bash
npm test -- --grep "login"
```

### Watch mode (auto-rerun on changes)
```bash
npm test
```

### Coverage report
```bash
npm run test:coverage
```

### UI mode (interactive)
```bash
npm run test:ui
```

## Backend Tests

### Run all tests
```bash
cd server
pytest
```

### Run specific test file
```bash
pytest tests/test_auth.py
```

### Run specific test function
```bash
pytest tests/test_auth.py::TestPasswordHashing::test_hash_password_creates_bcrypt_hash
```

### Run by marker
```bash
pytest -m unit          # Only unit tests
pytest -m integration   # Only integration tests
pytest -m auth          # Only auth tests
```

### Verbose output
```bash
pytest -v
```

### Show print statements
```bash
pytest -s
```

### Stop on first failure
```bash
pytest -x
```

### Coverage report
```bash
pytest --cov=app --cov-report=html
```

### Run in parallel
```bash
pytest -n auto
```

## Run All Tests (Both Frontend & Backend)

### Linux/Mac
```bash
./run-all-tests.sh
```

### Windows
```bash
run-all-tests.bat
```

## Continuous Testing

### Watch mode (auto-run on file changes)

Frontend:
```bash
cd client
npm test
```

Backend (requires pytest-watch):
```bash
cd server
pip install pytest-watch
ptw
```

## Debug Tests

### Frontend (Chrome DevTools)
```bash
cd client
npm test -- --inspect-brk
```

### Backend (Python debugger)
```bash
cd server
pytest --pdb
```

## Common Issues

### "Module not found" errors
```bash
npm install          # Frontend
pip install -r requirements.txt  # Backend
```

### Tests hanging
- Check for unclosed async operations
- Ensure all promises are resolved
- Check for infinite loops

### Random test failures
- Check for race conditions
- Ensure tests are isolated
- Clear mocks between tests

### Import errors
- Check file paths
- Verify module exports
- Check vitest/pytest configuration
