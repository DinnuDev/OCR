# JSON Extractor Builder - Feature Documentation

## 🎯 Overview

The **JSON Extractor Builder** is a production-grade visual tool for creating data extraction configurations for fixed-layout documents. It allows users to visually select regions on documents, define field types, organize data into hierarchical sections, and export extraction configurations as JSON.

## ✨ Key Features

### 1. **Visual Document Selection**
- Click and drag to create selection boxes on documents
- Resize and move selections with visual handles
- Lock selections to prevent accidental modifications
- Real-time coordinate display
- Zoom and pan support for precise selection

### 2. **Hierarchical Data Structure**
- Create nested sections and subsections
- Organize fields into logical groups
- Drag and drop fields between sections
- Collapsible tree view for easy navigation
- Search functionality across all fields

### 3. **Field Type Support**
- **Text**: Single-line text fields
- **Number**: Numeric values
- **Date**: Date fields
- **Checkbox**: Boolean values with custom checked/unchecked values
- **Radio**: Single-choice selection
- **Multi-line**: Multi-line text areas
- **Table**: Tabular data regions
- **Signature**: Signature capture areas
- **Custom**: User-defined field types

### 4. **Advanced Configuration**
- Field validation rules (required, regex patterns)
- Custom metadata for each field
- Page-specific field placement
- Coordinate-based positioning (relative to page dimensions)

### 5. **Import/Export**
- Export configurations as formatted JSON
- Import existing configurations
- Copy to clipboard
- Download as .json files

### 6. **Professional UI/UX**
- Responsive design for all screen sizes
- Keyboard shortcuts
- Undo/redo functionality
- Auto-save indicators
- Intuitive toolbar with zoom controls

## 📂 Architecture

### Component Structure

```
client/src/
├── contexts/
│   └── ExtractorContext.js          # Global state management
├── hooks/json-extractor/            # Custom hooks (future expansion)
├── components/json-extractor/
│   ├── DocumentViewerWithOverlay.jsx  # Document display + selection layer
│   ├── SelectionBox.jsx               # Individual selection component
│   ├── FieldFormModal.jsx             # Field configuration modal
│   ├── JSONTreePanel.jsx              # Hierarchical structure panel
│   └── TreeNode.jsx                   # Individual tree node with drag/drop
└── pages/json-extractor/
    ├── ExtractorListPage.jsx          # List all extractors
    └── BuilderPage.jsx                # Main builder interface
```

### State Management

The application uses **React Context API** with a reducer pattern for state management:

- **ExtractorContext**: Manages all extractor data, selections, and operations
- **localStorage**: Persists extractors between sessions
- **Undo/Redo**: History stack for reversible operations

### Key Technologies

- **React** (JavaScript) - UI framework
- **Ant Design** - UI component library
- **react-dnd** - Drag and drop functionality
- **react-hook-form** - Form validation and management
- **React Router** - Navigation

## 🚀 Usage Guide

### Creating a New Extractor

1. Navigate to **JSON Extractor** from the sidebar menu
2. Click **"Create Extractor"**
3. Enter:
   - **Extractor Name**: e.g., "Invoice Extractor"
   - **Document Type**: e.g., "Invoice"
4. Click **"Create"**

### Building the Extraction Config

#### Step 1: Load a Document
1. Click **"Load Document"** in the toolbar
2. Select an image or PDF of your fixed-layout document
3. The document appears in the left panel

#### Step 2: Create Sections
1. Click **"Add Section"** in the right panel
2. Enter section name (e.g., "Header", "Line Items", "Footer")
3. Create subsections by clicking the folder icon next to a section

#### Step 3: Select Regions
1. Click and drag on the document to create a selection box
2. A modal opens to configure the field:
   - **Field Name**: Label for this field
   - **Field Type**: Choose from text, number, date, etc.
   - **Section**: Select which section to place the field in
   - **Description**: Optional field description
   - **Validation**: Mark as required, add regex patterns
3. Click **"Add"** to save the field

#### Step 4: Organize and Refine
- **Move fields**: Drag fields from the tree to different sections
- **Edit fields**: Click the menu icon (•••) → Edit
- **Delete fields**: Click the menu icon → Delete
- **Lock fields**: Prevent accidental modification
- **Reorder**: Drag to reorder within sections

#### Step 5: Save and Export
1. Click **"Save"** in the toolbar to persist changes
2. Click **"Export"** to:
   - View the JSON configuration
   - Copy to clipboard
   - Download as .json file

### Managing Extractors

#### View All Extractors
- The list page shows all saved extractors
- Displays: name, document type, field count, section count, last updated

#### Edit an Extractor
- Click the **Edit** icon in the Actions column
- Opens the builder with the extractor loaded

#### Duplicate an Extractor
- Click the **Duplicate** icon
- Creates a copy with "(copy)" appended to the name

#### Delete an Extractor
- Click the **Delete** icon (trash bin)
- Confirm deletion in the modal

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl + Z` | Undo |
| `Ctrl + Y` | Redo |
| `Delete` | Delete selected field |
| `Ctrl + S` | Save extractor |

## 📋 JSON Configuration Format

### Example Output

```json
{
  "id": "extractor-1234567890",
  "name": "Invoice Extractor",
  "documentType": "Invoice",
  "version": 1,
  "pages": [],
  "sections": [
    {
      "id": "section-1",
      "name": "Header",
      "type": "section",
      "parentId": null,
      "children": [
        {
          "id": "field-1",
          "name": "Invoice Number",
          "type": "text",
          "coordinates": {
            "x": 100,
            "y": 50,
            "width": 200,
            "height": 30
          },
          "page": 1,
          "validation": {
            "required": true,
            "pattern": "^INV-[0-9]+$"
          },
          "metadata": {
            "description": "Unique invoice identifier"
          }
        }
      ]
    },
    {
      "id": "section-2",
      "name": "Line Items",
      "type": "section",
      "parentId": null,
      "children": [
        {
          "id": "subsection-1",
          "name": "Item Details",
          "type": "section",
          "parentId": "section-2",
          "children": [
            {
              "id": "field-2",
              "name": "Item Description",
              "type": "text",
              "coordinates": {
                "x": 50,
                "y": 200,
                "width": 300,
                "height": 25
              },
              "page": 1,
              "validation": {
                "required": true
              },
              "metadata": {}
            }
          ]
        }
      ]
    }
  ],
  "createdAt": "2026-02-14T10:30:00.000Z",
  "updatedAt": "2026-02-14T11:45:00.000Z"
}
```

### Field Schema

| Property | Type | Description |
|----------|------|-------------|
| `id` | string | Unique field identifier |
| `name` | string | Field label/name |
| `type` | string | Field type (text, number, date, etc.) |
| `coordinates` | object | `{ x, y, width, height }` - position on page |
| `page` | number | Page number (for multi-page documents) |
| `validation` | object | Validation rules (required, pattern) |
| `metadata` | object | Additional custom data |

### Section Schema

| Property | Type | Description |
|----------|------|-------------|
| `id` | string | Unique section identifier |
| `name` | string | Section name |
| `type` | string | Always "section" |
| `parentId` | string\|null | ID of parent section (null for root) |
| `children` | array | Child sections and fields |

## 🔧 Integration with OCR

### Using Extracted Configs

The exported JSON configurations can be used to:

1. **Automate OCR Processing**
   - Load the config to know where to extract text
   - Apply OCR to specific coordinates
   - Parse values based on field types

2. **Batch Processing**
   - Process multiple documents of the same layout
   - Extract data into structured JSON
   - Validate against field rules

3. **Template Matching**
   - Match document layout to saved configs
   - Auto-select appropriate extractor
   - Apply transformations

### Example Integration Code

```javascript
// Load extractor config
const config = JSON.parse(localStorage.getItem('ocr-extractors'));
const invoiceExtractor = config.find(e => e.documentType === 'Invoice');

// Process document
async function extractData(imageUrl, extractorConfig) {
  const results = {};
  
  for (const section of extractorConfig.sections) {
    results[section.name] = {};
    
    for (const field of section.children) {
      if (field.type !== 'section') {
        // Extract text from coordinates
        const text = await performOCR(
          imageUrl,
          field.coordinates,
          field.page
        );
        
        // Apply validation
        if (field.validation.required && !text) {
          throw new Error(`${field.name} is required`);
        }
        
        if (field.validation.pattern) {
          const regex = new RegExp(field.validation.pattern);
          if (!regex.test(text)) {
            throw new Error(`${field.name} does not match pattern`);
          }
        }
        
        results[section.name][field.name] = text;
      }
    }
  }
  
  return results;
}
```

## 🎨 Customization

### Adding Custom Field Types

Edit `FieldFormModal.jsx`:

```javascript
const fieldTypes = [
  // ... existing types
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone Number' },
  { value: 'currency', label: 'Currency' },
];
```

### Extending Validation Rules

Add custom validation in `FieldFormModal.jsx`:

```javascript
// Add new validation inputs
<Controller
  name="minLength"
  control={control}
  render={({ field }) => (
    <Form.Item label="Minimum Length">
      <InputNumber {...field} min={1} />
    </Form.Item>
  )}
/>
```

### Styling

Modify colors and appearance in `client/src/index.css`:

```css
/* Selection box colors */
.selection-box {
  border-color: #your-color;
  background-color: rgba(your-rgb, 0.1);
}
```

## 🐛 Troubleshooting

### Issue: Selections not appearing
**Solution**: Ensure coordinates are within document bounds. Check zoom level.

### Issue: Drag and drop not working
**Solution**: Verify `react-dnd` and `react-dnd-html5-backend` are installed.

### Issue: Extractor not saving
**Solution**: Check browser localStorage is enabled and not full.

### Issue: Document not loading
**Solution**: Ensure the image format is supported (PNG, JPG, JPEG, PDF).

## 📱 Responsive Design

The builder is fully responsive:

- **Desktop (>1024px)**: Full split view with document and tree panel
- **Tablet (768-1024px)**: Stacked layout with collapsible panels
- **Mobile (<768px)**: Single column, touch-optimized selection

## 🔒 Data Persistence

- **LocalStorage**: All extractors saved locally in browser
- **Export/Import**: Backup and restore via JSON
- **No Server Required**: Fully client-side operation

## 🚀 Future Enhancements

Potential additions:
- Multi-page document support
- Batch field creation
- Template library
- Real-time OCR preview
- Cloud sync
- Collaborative editing
- Version history
- Field conditional logic

## 📄 License

Part of the OCR Engine application. See main project README for license information.

## 🤝 Contributing

To contribute to the JSON Extractor Builder:

1. Add new components to `components/json-extractor/`
2. Update context in `ExtractorContext.js` for state changes
3. Follow existing patterns for drag-drop and modals
4. Test across different screen sizes
5. Document new field types or features

---

**Built with ❤️ for the OCR Engine Application**
