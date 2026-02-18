import { OCR_PLACEHOLDERS } from './constants.js';

export function simulateOCR(selection) {
  if (!selection || typeof selection !== 'object') {
    return '';
  }
  
  try {
    const randomIndex = Math.floor(Math.random() * OCR_PLACEHOLDERS.length);
    return OCR_PLACEHOLDERS[randomIndex] || '';
  } catch (error) {
    return '';
  }
}

export function buildExtractedJSON(sections) {
  if (!Array.isArray(sections)) {
    return {};
  }
  
  const result = {};
  
  try {
    sections.forEach((section) => {
      if (!section || !section.name || typeof section.name !== 'string') {
        return;
      }
      
      if (section.type === 'section') {
        const sectionData = {};
        
        if (section.coordinates && typeof section.coordinates === 'object') {
          sectionData._metadata = {
            page: section.page || 1,
            coordinates: section.coordinates,
            status: 'ready_for_extraction',
          };
        }
        
        if (Array.isArray(section.children) && section.children.length > 0) {
          section.children.forEach((child) => {
            if (!child || !child.name) {
              return;
            }
            
            if (child.type !== 'section') {
              sectionData[child.name] = {
                value: `[To be extracted from page ${child.page || 1}]`,
                type: child.type || 'text',
                coordinates: child.coordinates || null,
                extractionMethod: 'OCR',
              };
            } else {
              const nestedData = buildExtractedJSON([child]);
              Object.assign(sectionData, nestedData);
            }
          });
        }
        
        result[section.name] = sectionData;
      }
    });
    
    return result;
  } catch (error) {
    return result;
  }
}

export function downloadJSON(jsonContent, filename = 'data.json') {
  if (!jsonContent || typeof jsonContent !== 'string') {
    return false;
  }
  
  if (!filename || typeof filename !== 'string') {
    return false;
  }
  
  try {
    const blob = new Blob([jsonContent], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch (error) {
    return false;
  }
}

export async function copyToClipboard(text) {
  if (!text || typeof text !== 'string') {
    return false;
  }
  
  if (!navigator.clipboard) {
    return false;
  }
  
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    return false;
  }
}

export function generateLocalDocumentId() {
  return `local-${Date.now()}`;
}

export function extractorNeedsNameAndType(extractor) {
  if (!extractor || typeof extractor !== 'object') {
    return true;
  }
  
  return (
    !extractor.name ||
    typeof extractor.name !== 'string' ||
    extractor.name === 'Untitled Extractor' ||
    !extractor.documentType ||
    typeof extractor.documentType !== 'string' ||
    extractor.documentType === 'document'
  );
}

export function isValidSelection(selection) {
  if (!selection || typeof selection !== 'object') {
    return false;
  }
  
  return (
    typeof selection.x === 'number' &&
    typeof selection.y === 'number' &&
    typeof selection.width === 'number' &&
    typeof selection.height === 'number' &&
    !isNaN(selection.x) &&
    !isNaN(selection.y) &&
    !isNaN(selection.width) &&
    !isNaN(selection.height) &&
    selection.width > 0 &&
    selection.height > 0
  );
}

export function getFileExtension(filename) {
  if (!filename || typeof filename !== 'string') return 'unknown';
  const parts = filename.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : 'unknown';
}
