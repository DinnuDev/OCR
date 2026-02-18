export const ZOOM_LEVELS = [
  { value: 0.5, label: '50%' },
  { value: 0.75, label: '75%' },
  { value: 1, label: '100%' },
  { value: 1.5, label: '150%' },
  { value: 2, label: '200%' },
];

export const AUTO_SAVE_INTERVAL = 30000;

export const DEFAULT_EXTRACTOR_NAME = 'Untitled Extractor';
export const DEFAULT_DOCUMENT_TYPE = 'document';

export const OCR_PLACEHOLDERS = [
  'Invoice Number: INV-12345',
  'Date: 2024-01-15',
  'Amount: $1,234.56',
  'Customer Name',
  'Address Line 1',
  'Phone: (555) 123-4567',
  'Email: contact@example.com',
  'Tax ID: 12-3456789',
  'Order Number: ORD-98765',
  'Description',
  'Quantity',
  'Unit Price',
  'Total',
  'Company Name',
  'Street Address',
  'City, State ZIP',
  'Website: www.example.com',
];

export const FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'currency', label: 'Currency' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'array', label: 'Array' },
];

export const DOCUMENT_TYPES = [
  { value: 'invoice', label: 'Invoice' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'form', label: 'Form' },
  { value: 'contract', label: 'Contract' },
  { value: 'statement', label: 'Statement' },
  { value: 'report', label: 'Report' },
  { value: 'letter', label: 'Letter' },
  { value: 'other', label: 'Other' },
];

export const STORAGE_KEYS = {
  TEMPLATES: 'json-extraction-templates',
  EXTRACTORS: 'json-extractors',
};

export const SHORTCUTS = {
  CANCEL: 'Escape',
  SAVE: 's',
  UNDO: 'z',
  REDO: 'y',
};
