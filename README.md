# OCR Document Viewer Application

A full-featured document viewer application with OCR (Optical Character Recognition) capabilities. Built with React, Ant Design, and FastAPI.

## Features

- **Document Upload**: Support for PDF, images (PNG, JPG, TIFF), and Office documents (DOCX, XLSX)
- **Local OCR Processing**: Simulated OCR text extraction for all document types
- **Document Viewer**: View uploaded documents with zoom, pan, and navigation controls
- **OCR Results Panel**: View extracted text alongside the document
- **Document Management**: List, search, filter, and delete documents
- **Dashboard**: Overview of document statistics and recent uploads
- **Local Storage**: All data stored locally in browser (no backend required for basic operation)

## Project Structure

```
OCR/
├── client/                 # React frontend application
│   ├── src/
│   │   ├── app/           # App layout and routing
│   │   ├── components/    # Reusable components
│   │   │   └── viewer/    # Document viewer components
│   │   ├── pages/         # Page components
│   │   └── services/      # Data services
│   └── public/            # Static assets
├── server/                # FastAPI backend (optional)
│   ├── app/              # Server application
│   │   ├── main.py       # FastAPI endpoints
│   │   └── ocr/          # OCR processing module
│   ├── uploads/          # Uploaded files storage
│   └── results/          # OCR results storage
└── README.md
```

## Quick Start

### Frontend Only (Recommended for Testing)

The application works fully in local mode without any backend. All document processing and storage happens in the browser's localStorage.

1. **Install Dependencies**
   ```bash
   cd client
   npm install
   ```

2. **Start Development Server**
   ```bash
   npm run dev
   ```

3. **Open Application**
   - Navigate to `http://localhost:5173` (or the port shown in terminal)

### With Backend (Optional - for real OCR)

If you want to use the actual Tesseract OCR engine:

1. **Install Tesseract OCR**
   - Windows: Download from [UB-Mannheim Tesseract](https://github.com/UB-Mannheim/tesseract/wiki)
   - After installation, ensure Tesseract is in your PATH or installed to `C:\Program Files\Tesseract-OCR\`

2. **Install Python Dependencies**
   ```bash
   cd server
   pip install -r requirements.txt
   ```

3. **Start Backend Server**
   ```bash
   cd server/app
   python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
   ```

4. **Verify Backend**
   - Visit `http://localhost:8000/health` to check server status
   - Should show `tesseract_installed: true` if Tesseract is properly installed

## Usage

### Uploading Documents

1. Navigate to the **Upload** page
2. Drag and drop files or click to select
3. Supported formats:
   - PDF (.pdf)
   - Images (.png, .jpg, .jpeg, .tiff, .tif)
   - Word (.docx, .doc)
   - Excel (.xlsx, .xls)
4. Files are automatically processed with simulated OCR

### Viewing Documents

1. Navigate to **Documents** page or click on a document from Dashboard
2. Double-click any document to open the viewer
3. Use the toolbar for:
   - Zoom in/out
   - Navigate pages (for multi-page documents)
   - Toggle OCR panel
4. Copy extracted text from the OCR Results panel

### Managing Documents

- **Search**: Use the search bar to filter documents by name
- **Filter**: Filter by document type or status
- **View Modes**: Switch between list and grid view
- **Bulk Actions**: Select multiple documents for batch deletion
- **Download**: Download documents (if file stored locally)

## Local Storage

The application stores all data in browser localStorage:

- **Documents**: Metadata and OCR results stored in `ocr_documents`
- **File Content**: Actual file data stored as `file_{id}`
- **Annotations**: Drawing annotations stored as `annotations_{id}`

### Reset Data

To clear all stored data and reset to sample documents:
```javascript
// In browser console
localStorage.clear();
location.reload();
```

## Sample Documents

On first load, the application creates 5 sample documents:
- Annual Report 2025.pdf
- Invoice Scan.png
- Legal Contract.tiff
- Meeting Notes.docx
- Budget Report.xlsx

Each sample document includes realistic OCR text for demonstration.

## Development

### Frontend Scripts

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Run linting
npm run lint
```

### Backend Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | Health check with status |
| GET | `/health` | Detailed health information |
| POST | `/upload` | Upload a document |
| GET | `/documents` | List all documents |
| GET | `/document/{id}` | Get document metadata |
| GET | `/file/{id}` | Serve uploaded file |
| GET | `/ocr/{id}` | Get OCR text result |
| POST | `/ocr/{id}/reprocess` | Re-run OCR |
| DELETE | `/document/{id}` | Delete a document |
| GET | `/languages` | Get available OCR languages |

## Technology Stack

### Frontend
- **React 19** - UI library
- **Vite** - Build tool
- **Ant Design 6** - UI component library
- **React Router 7** - Client-side routing
- **React Query** - Data fetching/caching
- **react-pdf** - PDF rendering
- **pdfjs-dist** - PDF parsing

### Backend (Optional)
- **FastAPI** - Python web framework
- **pytesseract** - Tesseract OCR wrapper
- **Pillow** - Image processing
- **pdf2image** - PDF to image conversion

## Browser Support

- Chrome (recommended)
- Firefox
- Edge
- Safari

## Known Limitations

1. **File Size**: Large files (>5MB) may fail to store in localStorage
2. **OCR Accuracy**: Local mode uses simulated OCR text; use backend with Tesseract for actual OCR
3. **TIFF Support**: TIFF rendering depends on browser canvas support
4. **Office Documents**: Preview uses iframe-based rendering with limited fidelity

## Troubleshooting

### "File too large to store locally"
- Large files exceed localStorage quota (~5-10MB per item)
- Consider using smaller files or the backend for large file handling

### "Preview Not Available"
- Sample documents don't have actual file content stored
- Upload a new file to see full preview functionality

### Backend "Tesseract not installed"
- Install Tesseract from the link in Prerequisites
- Ensure `tesseract.exe` is in your system PATH
- Or install to `C:\Program Files\Tesseract-OCR\`

## License

MIT License - Feel free to use and modify for your projects.
