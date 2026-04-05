# 🚀 JSON Extractor Builder - Quick Start Guide

## ✅ Installation Complete!

The JSON Extractor Builder has been successfully integrated into your OCR Engine application.

## 📦 What Was Added

### New Dependencies
- ✅ `react-dnd` - Drag and drop functionality
- ✅ `react-dnd-html5-backend` - HTML5 backend for drag/drop
- ✅ `react-hook-form` - Form state management

### New Files Created

```
client/src/
├── contexts/
│   └── ExtractorContext.js              # State management (650+ lines)
├── components/json-extractor/
│   ├── DocumentViewerWithOverlay.jsx     # Selection overlay (280+ lines)
│   ├── SelectionBox.jsx                  # Draggable selection boxes (240+ lines)
│   ├── FieldFormModal.jsx                # Field configuration form (280+ lines)
│   ├── JSONTreePanel.jsx                 # Tree structure panel (320+ lines)
│   └── TreeNode.jsx                      # Individual tree nodes (190+ lines)
└── pages/json-extractor/
    ├── ExtractorListPage.jsx             # Extractor management (280+ lines)
    └── BuilderPage.jsx                   # Main builder UI (350+ lines)
```

### Modified Files
- ✅ `router.jsx` - Added routes for `/json-extractor` and `/json-extractor/builder/:id`
- ✅ `AppLayout.jsx` - Added "JSON Extractor" menu item with icon
- ✅ `main.jsx` - Wrapped app with `ExtractorProvider`

## 🎯 How to Access

1. **Start the application** (if not already running):
   ```bash
   cd D:\OCR\client
   npm run dev
   ```

2. **Open your browser** to: `http://localhost:5173`

3. **Navigate to JSON Extractor**:
   - Click "JSON Extractor" in the sidebar menu
   - OR visit: `http://localhost:5173/json-extractor`

## 🎨 First Time Usage

### Creating Your First Extractor

1. **Click "Create Extractor"** on the JSON Extractor page

2. **Fill in the form**:
   - **Extractor Name**: `Invoice Parser` (example)
   - **Document Type**: `Invoice` (example)
   - Click **Create**

3. **Load a sample document**:
   - Click **"Load Document"** in the toolbar
   - Select any image (PNG, JPG) or PDF
   - The document displays in the left panel

4. **Create a section**:
   - Click **"Add Section"** in the right panel
   - Name it: `Header Info`
   - Click **Add**

5. **Select a region**:
   - Click and drag on the document to create a selection box
   - A modal opens automatically

6. **Configure the field**:
   ```
   Field Name: Invoice Number
   Field Type: Text
   Section: Header Info
   Validation: [x] Required
   ```
   - Click **Add**

7. **See the result**:
   - The selection appears highlighted on the document
   - The field appears in the tree structure
   - Coordinates are automatically captured

8. **Save your work**:
   - Click **Save** in the toolbar
   - The extractor is saved to localStorage

## 🎮 Key Features to Try

### 1. Selection Manipulation
- **Resize**: Drag the corner/edge handles
- **Move**: Drag the selection box
- **Delete**: Click the X button or use the menu
- **Lock**: Click the lock icon to prevent changes
- **View Coords**: Coordinates display at the bottom of selection

### 2. Field Organization
- **Drag & Drop**: Drag fields between sections
- **Nested Sections**: Click folder icon to add subsections
- **Search**: Use the search box to find fields
- **Collapse/Expand**: Click arrows to show/hide sections

### 3. Field Types
Try different field types:
- **Text** - Regular text fields
- **Number** - Numeric values
- **Date** - Date fields
- **Checkbox** - Yes/No values
- **Custom** - Define your own types

### 4. Advanced Features
- **Zoom Controls**: Use toolbar zoom buttons or slider
- **Undo/Redo**: Ctrl+Z and Ctrl+Y
- **Export**: Copy JSON to clipboard or download
- **Import**: Load existing configurations

## 📊 Sample Use Case: Invoice Processing

### Step-by-Step Example

1. **Create extractor**: "Invoice Parser" / "Invoice"

2. **Create sections**:
   - Header
   - Vendor Info
   - Line Items
   - Totals

3. **Add fields to Header**:
   - Invoice Number (text, required, pattern: `^INV-\d+$`)
   - Invoice Date (date, required)
   - Due Date (date)

4. **Add fields to Vendor Info**:
   - Vendor Name (text, required)
   - Vendor Address (multi-line)
   - Vendor Phone (text, pattern: phone regex)

5. **Add fields to Line Items**:
   - Create subsection: "Item 1"
     - Description (text)
     - Quantity (number)
     - Unit Price (number)
     - Total (number)

6. **Add fields to Totals**:
   - Subtotal (number, required)
   - Tax (number)
   - Grand Total (number, required)

7. **Export the configuration**:
   ```json
   {
     "documentType": "Invoice",
     "sections": [
       {
         "name": "Header",
         "children": [...]
       },
       ...
     ]
   }
   ```

## 🔍 Testing the Feature

### Quick Test Checklist

- [ ] Can create a new extractor
- [ ] Can load a document image
- [ ] Can create sections
- [ ] Can draw selections on document
- [ ] Can configure field properties
- [ ] Can see fields in tree structure
- [ ] Can drag fields between sections
- [ ] Can resize and move selections
- [ ] Can save extractor
- [ ] Can export JSON
- [ ] Can return to list and see saved extractor
- [ ] Can edit existing extractor
- [ ] Can delete extractor

## 🎥 Workflow Demo

```
1. Create Extractor
   ↓
2. Load Document (sample invoice/form/ID)
   ↓
3. Create Sections (organize data logically)
   ↓
4. Select Regions (click & drag on document)
   ↓
5. Configure Fields (name, type, validation)
   ↓
6. Organize (drag fields to sections)
   ↓
7. Save & Export (get JSON config)
   ↓
8. Use Config (integrate with OCR processing)
```

## 💡 Pro Tips

### Efficient Selection
- **Zoom in** for precise coordinate selection
- **Lock** selections after positioning to avoid accidents
- **Name clearly** for easy identification
- **Use sections** to group related fields

### Best Practices
1. **Start with major sections** before adding fields
2. **Test on multiple documents** of same layout
3. **Use validation rules** to catch errors early
4. **Export regularly** to backup your work
5. **Use descriptive names** for fields and sections

### Keyboard Shortcuts
- `Ctrl + Z` - Undo
- `Ctrl + Y` - Redo
- `Delete` - Remove selected field
- `Ctrl + S` - Save (when focused on document)

## 🐛 Common Issues & Solutions

### Selection Not Appearing?
- Check if you clicked "Add" in the modal
- Verify a section is selected
- Ensure document is loaded

### Can't Drag Selection?
- Check if selection is locked (unlock it)
- Make sure you're not in creation mode

### Save Not Working?
- Ensure all fields have sections
- Check browser localStorage is enabled
- Try exporting as backup

### Performance Slow?
- Reduce number of selections on screen
- Close other browser tabs
- Use smaller document images

## 📚 Next Steps

1. **Read the full documentation**: `JSON_EXTRACTOR_README.md`
2. **Create test extractors** for different document types
3. **Integrate with OCR pipeline** using exported configs
4. **Customize field types** for your specific needs
5. **Share feedback** on features you need

## 🎯 Real-World Applications

### Document Types You Can Process:
- ✅ Invoices
- ✅ Purchase Orders
- ✅ Medical Forms
- ✅ Insurance Claims
- ✅ ID Cards
- ✅ Certificates
- ✅ Tax Forms
- ✅ Receipts
- ✅ Contracts
- ✅ Applications

### What You Get:
- **Structured JSON configs** for each document type
- **Reusable templates** for batch processing
- **Validation rules** for data quality
- **Coordinate-based extraction** for fixed layouts
- **Hierarchical organization** for complex documents

## 🚀 Integration Example

```javascript
// Load your saved extractor
const extractors = JSON.parse(localStorage.getItem('ocr-extractors'));
const invoiceExtractor = extractors.find(e => e.name === 'Invoice Parser');

// Use it to process documents
async function processInvoice(imagePath) {
  const extractedData = {};
  
  for (const section of invoiceExtractor.sections) {
    for (const field of section.children) {
      if (field.type !== 'section') {
        // Extract text using coordinates
        const text = await extractTextFromCoordinates(
          imagePath,
          field.coordinates,
          field.page
        );
        
        extractedData[field.name] = text;
      }
    }
  }
  
  return extractedData;
}
```

## ✅ Success Indicators

You'll know it's working when:
- ✅ You can see "JSON Extractor" in sidebar
- ✅ List page shows "Create Extractor" button
- ✅ Builder page has document viewer and tree panel
- ✅ Selections can be drawn and configured
- ✅ JSON export contains your field definitions
- ✅ Saved extractors persist after page refresh

## 🎉 You're All Set!

The JSON Extractor Builder is now fully integrated and ready to use. Start creating extraction configurations for your document processing workflows!

---

**Questions or Issues?**
- Check the detailed documentation in `JSON_EXTRACTOR_README.md`
- Review component code for customization examples
- Test with sample documents first

**Happy Extracting! 🎯**
