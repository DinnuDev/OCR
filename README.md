# OCR Document Viewer Application

A full-featured document viewer application with OCR (Optical Character Recognition) capabilities. Built with React, Ant Design, and FastAPI with Tesseract OCR integration.

---

## 🚀 Quick Start

**Already have prerequisites installed?** Just run:

```batch
start.bat
```

This single command will:
- ✅ Check for git updates
- ✅ Verify prerequisites
- ✅ Start the backend server
- ✅ Start the frontend client
- ✅ Open your browser automatically

**First time setup?** See [Installation Guide](#installation-guide) below.

---

## Table of Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Project Structure](#project-structure)
- [Installation Guide](#installation-guide)
- [Running the Application](#running-the-application)
- [Database Portability](#database-portability)
- [Usage Guide](#usage-guide)
- [API Documentation](#api-documentation)
- [Development Guide](#development-guide)
- [Technology Stack](#technology-stack)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Features

- **Document Upload**: Support for PDF, images (PNG, JPG, TIFF), and Office documents (DOCX, XLSX)
- **Real OCR Processing**: Tesseract OCR engine integration for actual text extraction
- **Document Viewer**: View uploaded documents with zoom, pan, and navigation controls
- **OCR Results Panel**: View extracted text alongside the document
- **Document Management**: List, search, filter, and delete documents
- **Dashboard**: Overview of document statistics and recent uploads
- **Annotations**: Draw and save annotations on documents
- **Multi-language OCR**: Support for multiple OCR languages
- **Portable Database**: Database file can be copied between machines - perfect for team sharing and cloning repos

---

## Prerequisites

Before you begin, ensure you have the following installed:

### Required Software

| Software | Version | Purpose |
|----------|---------|---------|
| Node.js | 18.x or later | Frontend runtime |
| npm | 9.x or later | Package manager |
| Python | 3.9 or later | Backend runtime |
| pip | Latest | Python package manager |
| Tesseract OCR | 5.x | OCR engine |
| Poppler | Latest | PDF to image conversion |
| Git | Latest | Version control |

---

### Installing Tesseract OCR

#### Windows

1. **Download the installer** from [UB-Mannheim Tesseract](https://github.com/UB-Mannheim/tesseract/wiki)
2. Run the installer (e.g., `tesseract-ocr-w64-setup-5.x.x.exe`)
3. **Important**: During installation, select additional language packs if needed
4. Default installation path: `C:\Program Files\Tesseract-OCR\`
5. **Add to PATH** (if not done automatically):
   - Open System Properties → Advanced → Environment Variables
   - Add `C:\Program Files\Tesseract-OCR\` to your `Path` variable
6. **Verify installation**:
   ```powershell
   tesseract --version
   ```

#### macOS

```bash
# Using Homebrew
brew install tesseract

# Install additional language packs
brew install tesseract-lang

# Verify installation
tesseract --version
```

#### Linux (Ubuntu/Debian)

```bash
# Install Tesseract
sudo apt-get update
sudo apt-get install tesseract-ocr

# Install additional language packs
sudo apt-get install tesseract-ocr-eng tesseract-ocr-fra tesseract-ocr-deu

# Verify installation
tesseract --version
```

#### Linux (Fedora/CentOS)

```bash
sudo dnf install tesseract tesseract-langpack-eng
```

---

### Installing Poppler (Required for PDF Processing)

Poppler is required by `pdf2image` to convert PDF pages to images for OCR.

#### Windows

1. **Download** from [Poppler for Windows](https://github.com/oschwartz10612/poppler-windows/releases)
2. Extract to a folder (e.g., `C:\Program Files\poppler-xx\`)
3. **Add to PATH**:
   - Add `C:\Program Files\poppler-xx\Library\bin\` to your `Path` environment variable
4. **Verify installation**:
   ```powershell
   pdftoppm -v
   ```

#### macOS

```bash
brew install poppler
```

#### Linux (Ubuntu/Debian)

```bash
sudo apt-get install poppler-utils
```

---

## Project Structure

```
OCR/
├── client/                     # React frontend application
│   ├── src/
│   │   ├── app/               # App layout and routing
│   │   │   ├── AppLayout.jsx  # Main layout component
│   │   │   └── router.jsx     # Route definitions
│   │   ├── components/        # Reusable components
│   │   │   ├── viewer/        # Document viewer components
│   │   │   │   ├── UnifiedViewer.jsx
│   │   │   │   ├── ImageRenderer.jsx
│   │   │   │   ├── PdfRenderer.jsx
│   │   │   │   └── ...
│   │   │   └── FileUploader.jsx
│   │   ├── pages/             # Page components
│   │   │   ├── Dashboard.jsx
│   │   │   ├── Documents.jsx
│   │   │   ├── Upload.jsx
│   │   │   └── Viewer.jsx
│   │   └── services/          # API services
│   │       └── documentService.js
│   ├── public/                # Static assets
│   ├── package.json
│   └── vite.config.js         # Vite configuration with proxy
├── server/                    # FastAPI backend
│   ├── app/
│   │   ├── main.py           # FastAPI application & endpoints
│   │   └── ocr/
│   │       ├── engine.py     # Tesseract OCR integration
│   │       └── __init__.py
│   ├── uploads/              # Uploaded files storage (auto-created)
│   ├── results/              # OCR results storage (auto-created)
│   └── requirements.txt      # Python dependencies
├── shared/                   # Shared resources
└── README.md
```

---

## Installation Guide

### Step 1: Clone the Repository

```bash
git clone <repository-url>
cd OCR
```

### Step 2: Install Frontend Dependencies

```bash
cd client
npm install
```

### Step 3: Install Backend Dependencies

```bash
cd ../server
pip install -r requirements.txt
```

Or using a virtual environment (recommended):

```bash
cd server
python -m venv venv

# Windows
.\venv\Scripts\activate

# macOS/Linux
source venv/bin/activate

pip install -r requirements.txt
```

### Step 4: Verify Tesseract Installation

```bash
# Test Tesseract
tesseract --version

# Test Python integration
python -c "import pytesseract; print(pytesseract.get_tesseract_version())"
```

---

## Running the Application

### Option 1: Full Stack (Frontend + Backend with OCR)

**Terminal 1 - Start Backend:**
```bash
cd server/app
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

**Terminal 2 - Start Frontend:**
```bash
cd client
npm run dev
```

**Access the application:**
- Frontend: http://localhost:5173
- Backend API: http://localhost:8000
- API Docs: http://localhost:8000/docs (Swagger UI)
- Health Check: http://localhost:8000/health

### Option 2: Frontend Only (Demo Mode)

If you just want to test the UI without OCR functionality:

```bash
cd client
npm run dev
```

The frontend will show simulated OCR results for uploaded documents.

---

### Verifying the Setup

1. **Check Backend Health:**
   ```bash
   curl http://localhost:8000/health
   ```
   Expected response:
   ```json
   {
     "status": "healthy",
     "tesseract_installed": true,
     "supported_languages": ["eng", "..."]
   }
   ```

2. **Check Tesseract Languages:**
   ```bash
   curl http://localhost:8000/languages
   ```

3. **Frontend should connect to backend:**
   - Upload a document
   - OCR should process within 5-30 seconds depending on file size
   - Check OCR results in the viewer panel

---

## Database Portability

The database uses **standard SQLite** (not encrypted at file level), making it **portable across machines**. This is perfect for:
- ✅ Cloning the repository to different computers
- ✅ Sharing database structure with team members
- ✅ Easy backup and restore
- ✅ Version control (if desired)

### How It Works

- **Database File**: `server/data/ocr_engine.db` is standard SQLite (not encrypted)
- **Column Encryption**: Sensitive data (file contents, OCR text, passwords) is encrypted within database columns
- **Storage Key**: `server/data/.storage_key` is auto-generated per machine

### Copy Database to Another Machine

**Option 1: Share Structure Only (Recommended for Teams)**
```bash
# Copy just the database file
cp server/data/ocr_engine.db /path/to/new/machine/
```

**What's included:**
- ✅ All schemas and extraction rules
- ✅ User accounts (passwords will need reset)
- ✅ Workflow configurations
- ✅ Document metadata

**What's NOT included:**
- ❌ Uploaded file contents (encrypted per-machine)
- ❌ OCR results (encrypted per-machine)

**Option 2: Full Migration (Including Data)**
```bash
# Copy both files
cp server/data/ocr_engine.db /path/to/new/machine/
cp server/data/.storage_key /path/to/new/machine/  # ⚠️ Keep secure!
```

**What's included:**
- ✅ Everything from Option 1
- ✅ All uploaded files
- ✅ All OCR results
- ✅ Complete data clone

### More Information

See [server/DATABASE_PORTABILITY.md](server/DATABASE_PORTABILITY.md) for detailed documentation including:
- Security implications
- Migration from encrypted databases
- FAQ and troubleshooting

---

## Usage Guide

### Uploading Documents

1. Navigate to the **Upload** page from the sidebar
2. Drag and drop files or click the upload area to select files
3. **Supported formats:**
   | Format | Extension | OCR Support |
   |--------|-----------|-------------|
   | PDF | .pdf | ✅ Full |
   | PNG | .png | ✅ Full |
   | JPEG | .jpg, .jpeg | ✅ Full |
   | TIFF | .tiff, .tif | ✅ Full |
   | Word | .docx, .doc | ⚠️ Limited |
   | Excel | .xlsx, .xls | ⚠️ Limited |

4. Files are automatically uploaded and OCR processing begins
5. Processing status shows in real-time

### Viewing Documents

1. Navigate to **Documents** page or Dashboard
2. Double-click any document to open in viewer
3. **Viewer Controls:**
   - **Zoom**: Use toolbar buttons or mouse wheel
   - **Pan**: Click and drag on the document
   - **Pages**: Navigate multi-page PDFs with arrows
   - **OCR Panel**: Toggle to show/hide extracted text
   - **Annotations**: Draw, highlight, or add notes

### Managing Documents

| Action | How To |
|--------|--------|
| Search | Use search bar to filter by filename |
| Filter | Filter by type (PDF, Image, etc.) or status |
| Sort | Click column headers to sort |
| Select | Checkbox to select single/multiple documents |
| Delete | Select and click Delete, or right-click context menu |
| Download | Click download icon to save original file |
| Re-process | Re-run OCR if needed via context menu |

---

## API Documentation

The backend exposes a RESTful API at `http://localhost:8000`.

### Endpoints

#### Health & Status

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/` | Basic health check |
| `GET` | `/health` | Detailed health status with Tesseract info |
| `GET` | `/languages` | List available OCR languages |

#### Document Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/upload` | Upload a new document |
| `GET` | `/documents` | List all documents |
| `GET` | `/document/{id}` | Get document metadata |
| `GET` | `/file/{id}` | Download/serve original file |
| `DELETE` | `/document/{id}` | Delete a document |

#### OCR Operations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/ocr/{id}` | Get OCR results for a document |
| `POST` | `/ocr/{id}/reprocess` | Re-run OCR on a document |

#### Annotations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/annotations/{id}` | Get annotations for a document |
| `POST` | `/annotations/{id}` | Save annotations for a document |

### Example API Calls

**Upload a document:**
```bash
curl -X POST "http://localhost:8000/upload" \
  -F "file=@document.pdf"
```

**Get document list:**
```bash
curl "http://localhost:8000/documents"
```

**Get OCR results:**
```bash
curl "http://localhost:8000/ocr/{document_id}"
```

**Re-process OCR with specific language:**
```bash
curl -X POST "http://localhost:8000/ocr/{document_id}/reprocess?language=deu"
```

### API Response Formats

**Document Object:**
```json
{
  "id": "uuid-string",
  "filename": "document.pdf",
  "type": "application/pdf",
  "size": 1024000,
  "uploadedAt": "2025-01-15T10:30:00Z",
  "status": "processed",
  "ocrText": "Extracted text content...",
  "pageCount": 5
}
```

**Health Response:**
```json
{
  "status": "healthy",
  "tesseract_installed": true,
  "tesseract_version": "5.3.0",
  "supported_languages": ["eng", "fra", "deu", "spa"],
  "upload_dir": "/path/to/uploads"
}
```

---

## Development Guide

### Project Configuration

#### Frontend (Vite)

The frontend uses Vite with a proxy configuration to forward API requests to the backend.

**vite.config.js:**
```javascript
export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, '')
      }
    }
  }
})
```

#### Backend (FastAPI)

**Environment Variables:**
| Variable | Default | Description |
|----------|---------|-------------|
| `TESSERACT_CMD` | auto-detect | Path to Tesseract executable |
| `UPLOAD_DIR` | `./uploads` | Directory for uploaded files |
| `RESULTS_DIR` | `./results` | Directory for OCR results |

### Frontend Scripts

```bash
# Start development server with hot reload
npm run dev

# Build production bundle
npm run build

# Preview production build locally
npm run preview

# Run ESLint
npm run lint

# Fix linting issues
npm run lint -- --fix
```

### Backend Development

```bash
# Start with auto-reload
cd server/app
python -m uvicorn main:app --reload

# Run with specific host/port
python -m uvicorn main:app --host 0.0.0.0 --port 8000

# View API documentation
# Open http://localhost:8000/docs

# Run with debugging
python -m uvicorn main:app --reload --log-level debug
```

### Adding New OCR Languages

1. **Install language pack:**
   - Windows: Re-run Tesseract installer and select languages
   - macOS: `brew install tesseract-lang`
   - Linux: `sudo apt-get install tesseract-ocr-{lang}`

2. **Verify installation:**
   ```bash
   tesseract --list-langs
   ```

3. **Use in API:**
   ```bash
   curl -X POST "http://localhost:8000/ocr/{id}/reprocess?language=deu"
   ```

### Code Style

**Frontend:**
- ESLint configuration in `client/eslint.config.js`
- Use Prettier for formatting
- Follow React best practices

**Backend:**
- Follow PEP 8 style guide
- Use type hints
- Document functions with docstrings

---

## Technology Stack

### Frontend

| Technology | Version | Purpose |
|------------|---------|---------|
| React | 19.x | UI library |
| Vite | 6.x | Build tool & dev server |
| Ant Design | 6.x | UI component library |
| React Router | 7.x | Client-side routing |
| TanStack Query | 5.x | Data fetching & caching |
| react-pdf | 9.x | PDF rendering |
| pdfjs-dist | 4.x | PDF parsing |
| Axios | 1.x | HTTP client |

### Backend

| Technology | Version | Purpose |
|------------|---------|---------|
| FastAPI | 0.115.x | Web framework |
| Uvicorn | 0.34.x | ASGI server |
| pytesseract | 0.3.x | Tesseract Python wrapper |
| Pillow | 11.x | Image processing |
| pdf2image | 1.17.x | PDF to image conversion |
| python-multipart | 0.0.x | File upload handling |

### External Dependencies

| Dependency | Purpose |
|------------|---------|
| Tesseract OCR | Core OCR engine |
| Poppler | PDF rendering (pdf2image) |

---

## Troubleshooting

### Common Issues

#### Tesseract Not Found

**Error:** `TesseractNotFoundError: tesseract is not installed or it's not in your PATH`

**Solutions:**

1. **Verify Tesseract is installed:**
   ```bash
   tesseract --version
   ```

2. **Windows - Add to PATH:**
   ```powershell
   # Check if Tesseract exists
   Test-Path "C:\Program Files\Tesseract-OCR\tesseract.exe"
   
   # Add to PATH temporarily
   $env:Path += ";C:\Program Files\Tesseract-OCR"
   ```

3. **Set explicit path in Python:**
   ```python
   import pytesseract
   pytesseract.pytesseract.tesseract_cmd = r'C:\Program Files\Tesseract-OCR\tesseract.exe'
   ```

---

#### PDF Processing Fails

**Error:** `PDFInfoNotInstalledError: Unable to get page count. Is poppler installed?`

**Solutions:**

1. **Install Poppler** (see Prerequisites section)

2. **Windows - Verify PATH:**
   ```powershell
   pdftoppm -v
   ```

3. **Specify Poppler path:**
   ```python
   from pdf2image import convert_from_path
   images = convert_from_path('doc.pdf', poppler_path=r'C:\path\to\poppler\bin')
   ```

---

#### Backend Won't Start

**Error:** `ModuleNotFoundError: No module named 'xxx'`

**Solutions:**

1. **Install dependencies:**
   ```bash
   cd server
   pip install -r requirements.txt
   ```

2. **Use virtual environment:**
   ```bash
   python -m venv venv
   .\venv\Scripts\activate  # Windows
   source venv/bin/activate  # macOS/Linux
   pip install -r requirements.txt
   ```

---

#### Frontend Can't Connect to Backend

**Symptom:** Upload fails, API errors in console

**Solutions:**

1. **Verify backend is running:**
   ```bash
   curl http://localhost:8000/health
   ```

2. **Check proxy configuration** in `client/vite.config.js`

3. **Check CORS settings** in backend if not using proxy

4. **Verify ports:** Frontend (5173), Backend (8000)

---

#### OCR Returns Empty or Garbled Text

**Possible Causes:**
- Image quality too low
- Wrong language selected
- Scanned at wrong DPI

**Solutions:**

1. **Use appropriate language:**
   ```bash
   curl -X POST "http://localhost:8000/ocr/{id}/reprocess?language=deu"
   ```

2. **Improve image quality:** Minimum 300 DPI recommended

3. **Pre-process images:** Increase contrast, remove noise

---

#### Large File Upload Fails

**Error:** `413 Request Entity Too Large` or timeout

**Solutions:**

1. **Increase upload limit** in backend:
   ```python
   # In main.py
   @app.post("/upload")
   async def upload_file(file: UploadFile = File(..., max_size=50*1024*1024)):
   ```

2. **For very large files:** Consider splitting PDFs

---

### Debug Mode

**Enable detailed logging:**

```bash
# Backend with debug logging
python -m uvicorn main:app --reload --log-level debug

# Check Tesseract directly
tesseract image.png output -l eng
```

### Getting Help

1. Check the [Tesseract documentation](https://tesseract-ocr.github.io/)
2. FastAPI docs at http://localhost:8000/docs
3. Check browser console for frontend errors
4. Check terminal output for backend errors

---

## Browser Support

| Browser | Support Level |
|---------|--------------|
| Chrome | ✅ Full (Recommended) |
| Firefox | ✅ Full |
| Edge | ✅ Full |
| Safari | ✅ Full |

---

## Known Limitations

1. **File Size**: Very large files (>50MB) may cause memory issues
2. **OCR Accuracy**: Depends on image quality and Tesseract training data
3. **TIFF Support**: Multi-page TIFF rendering depends on browser
4. **Office Documents**: Direct OCR not supported (convert to PDF first)
5. **Handwritten Text**: Limited accuracy with default Tesseract models

---

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit changes: `git commit -am 'Add my feature'`
4. Push to branch: `git push origin feature/my-feature`
5. Submit a Pull Request

---

## License

MIT License - Feel free to use and modify for your projects.

---

## Quick Reference

### Start Everything

```bash
# Terminal 1 - Backend
cd server/app
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2 - Frontend
cd client
npm run dev
```

### URLs

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:8000 |
| API Docs | http://localhost:8000/docs |
| Health Check | http://localhost:8000/health |
