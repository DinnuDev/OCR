# Quick Start Guide - Server is Ready!

## ✅ All Issues Fixed!

**Status**: All Python dependencies are installed, and Tesseract + Poppler are detected.

---

## 🚀 To Start the Server

### Open a NEW PowerShell terminal and run:

```powershell
cd D:\OCR\server
cmd /c start_server.bat
```

**Keep that terminal window open!** The server will run there.

You should see:
```
✓ Tesseract found at: C:\Program Files\Tesseract-OCR\tesseract.exe
✓ Tesseract OCR is installed and ready
✓ Available languages: eng, osd
INFO:     Uvicorn running on http://127.0.0.1:8000
```

---

## 🔗 Access Points

Once the server is running:
- **Health Check**: http://localhost:8000/health
- **API Docs**: http://localhost:8000/docs  
- **Interactive API**: http://localhost:8000/redoc

---

## 🖥️ Start the Frontend

In **another new terminal**:

```powershell
cd D:\OCR\client
npm run dev
```

Then open: **http://localhost:5173**

---

## ⚠️ Important Notes

1. **PATH Variables**: Tesseract and Poppler are installed but may not be in your system PATH yet. The `start_server.bat` script handles this automatically by adding them to PATH for that session.

2. **To make PATH permanent** (so you can use `tesseract` command anywhere):
   - Right-click "This PC" → Properties → Advanced system settings
   - Environment Variables → System variables → Path → Edit
   - Add these two lines:
     - `C:\Program Files\Tesseract-OCR`
     - `C:\Program Files\poppler-25.12.0\Library\bin`
   - Click OK and restart PowerShell

3. **Server Port**: The server uses port 8000. If you get "address already in use" error, run:
   ```powershell
   Get-NetTCPConnection -LocalPort 8000 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
   ```

---

## 📝 What Was Fixed

1. ✅ All Python packages installed in virtual environment
2. ✅ Tesseract OCR (5.5.0) installed and working
3. ✅ Poppler (25.12.0) installed and working
4. ✅ Server startup scripts created (`start_server.bat` and `start_server.ps1`)
5. ✅ Python integration with Tesseract verified

---

## 🎯 Test the OCR

1. Start both servers (backend + frontend)
2. Go to http://localhost:5173
3. Upload a PDF or image
4. Watch the OCR extract text automatically!

---

**Everything is ready to go!** Just start the servers in separate terminals and you're all set.
