export function suggestFieldFromSelection(coordinates, ocrText = '', documentContext = {}) {
  if (!coordinates || typeof coordinates !== 'object') {
    return getDefaultSuggestion();
  }
  
  if (typeof ocrText !== 'string') {
    ocrText = '';
  }
  
  const suggestions = {
    name: '',
    type: 'text',
    suggestedValidation: {},
    confidence: 0,
  };

  try {
    if (ocrText && ocrText.trim()) {
      const textSuggestion = analyzeOCRText(ocrText);
      if (textSuggestion) {
        return textSuggestion;
      }
    }
    
    suggestions.name = suggestNameByPosition(coordinates, documentContext);
    suggestions.type = suggestTypeByPosition(coordinates, documentContext);
    suggestions.confidence = 0.4;
    
    return suggestions;
  } catch (error) {
    return getDefaultSuggestion();
  }
}

function getDefaultSuggestion() {
  return {
    name: 'field',
    type: 'text',
    suggestedValidation: {},
    confidence: 0.3,
  };
}

function analyzeOCRText(ocrText) {
  if (!ocrText || typeof ocrText !== 'string') return null;
  
  try {
    const textLower = ocrText.toLowerCase();
    
    if (textLower.includes('email') || textLower.includes('@')) {
      return {
        name: 'email',
        type: 'email',
        suggestedValidation: { pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' },
        confidence: 0.9,
      };
    }
    
    if (textLower.includes('phone') || textLower.includes('tel') || /\(\d{3}\)/.test(ocrText)) {
      return {
        name: 'phone',
        type: 'phone',
        suggestedValidation: { pattern: '^[\\d\\s\\(\\)\\-\\+]+$' },
        confidence: 0.85,
      };
    }
    
    if (textLower.includes('date') || /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(ocrText)) {
      return {
        name: 'date',
        type: 'date',
        confidence: 0.9,
      };
    }
    
    if (textLower.includes('amount') || textLower.includes('total') || 
        textLower.includes('price') || /[\$€£]\s*\d+/.test(ocrText)) {
      return {
        name: textLower.includes('total') ? 'total_amount' : 'amount',
        type: 'currency',
        suggestedValidation: { min: 0 },
        confidence: 0.85,
      };
    }
    
    if (textLower.includes('quantity') || textLower.includes('count') || 
        /^\d+$/.test(ocrText.trim())) {
      return {
        name: 'quantity',
        type: 'number',
        confidence: 0.8,
      };
    }
    
    if (textLower.includes('name')) {
      return {
        name: 'name',
        type: 'text',
        confidence: 0.8,
      };
    }
    
    if (textLower.includes('address') || textLower.includes('street')) {
      return {
        name: 'address',
        type: 'text',
        confidence: 0.8,
      };
    }
    
    const words = ocrText.split(/[\s:,]+/).filter(w => w && w.length > 2);
    if (words.length > 0) {
      return {
        name: words[0].toLowerCase().replace(/[^a-z0-9]/g, '_'),
        type: 'text',
        confidence: 0.5,
      };
    }
    
    return null;
  } catch (error) {
    return null;
  }
}

function suggestNameByPosition(coordinates, context) {
  if (!coordinates || typeof coordinates !== 'object') {
    return 'field';
  }
  
  try {
    const { x = 0, y = 0 } = coordinates;
    
    if (y < 200) {
      if (x < 300) return 'document_number';
      if (x > 400) return 'date';
    }
    
    if (x < 200) return 'label';
    if (x > 400) return 'value';
    return 'field';
  } catch (error) {
    return 'field';
  }
}

function suggestTypeByPosition(coordinates, context) {
  if (!coordinates || typeof coordinates !== 'object') {
    return 'text';
  }
  
  try {
    const { x = 0, y = 0, width = 0, height = 0 } = coordinates;
    
    if (height < 30) return 'text';
    if (width > 100 && height > 50) return 'text';
    if (Math.abs(width - height) < 10 && width < 30) return 'checkbox';
    return 'text';
  } catch (error) {
    return 'text';
  }
}

export function suggestSectionName(coordinates, existingSections = [], ocrText = '') {
  if (!coordinates || typeof coordinates !== 'object') {
    return 'section';
  }
  
  if (!Array.isArray(existingSections)) {
    existingSections = [];
  }
  
  try {
    if (ocrText && typeof ocrText === 'string') {
      const textLower = ocrText.toLowerCase();
      
      const sectionKeywords = {
        'billing': 'billing_information',
        'shipping': 'shipping_address',
        'payment': 'payment_details',
        'customer': 'customer_information',
        'product': 'product_details',
        'item': 'items',
        'total': 'totals',
        'note': 'notes',
        'term': 'terms_and_conditions',
      };
      
      for (const [keyword, sectionName] of Object.entries(sectionKeywords)) {
        if (textLower.includes(keyword)) {
          return makeUniqueName(sectionName, existingSections);
        }
      }
      
      const words = ocrText.split(/[\s:,]+/).filter(w => w && w.length > 2);
      if (words.length > 0) {
        const name = words[0].toLowerCase().replace(/[^a-z0-9]/g, '_') + '_section';
        return makeUniqueName(name, existingSections);
      }
    }
    
    const { y = 0 } = coordinates;
    if (y < 200) return makeUniqueName('header_section', existingSections);
    if (y > 600) return makeUniqueName('footer_section', existingSections);
    
    return makeUniqueName('section', existingSections);
  } catch (error) {
    return 'section';
  }
}

function makeUniqueName(baseName, existingItems) {
  if (!baseName || typeof baseName !== 'string') {
    return 'item';
  }
  
  if (!Array.isArray(existingItems)) {
    return baseName;
  }
  
  try {
    const existingNames = existingItems
      .filter(item => item && typeof item.name === 'string')
      .map(item => item.name)
      .filter(Boolean);
    
    if (!existingNames.includes(baseName)) {
      return baseName;
    }
    
    let counter = 1;
    let uniqueName = `${baseName}_${counter}`;
    while (existingNames.includes(uniqueName) && counter < 100) {
      counter++;
      uniqueName = `${baseName}_${counter}`;
    }
    
    return uniqueName;
  } catch (error) {
    return baseName;
  }
}

export function analyzeDocumentStructure(sections) {
  const structure = {
    totalSections: 0,
    totalFields: 0,
    sectionsByDepth: {},
    fieldTypes: {},
  };
  
  if (!Array.isArray(sections)) {
    return structure;
  }
  
  try {
    function traverse(items, depth = 0) {
      if (!Array.isArray(items)) return;
      
      items.forEach(item => {
        if (!item || typeof item !== 'object') return;
        
        if (item.type === 'section') {
          structure.totalSections++;
          structure.sectionsByDepth[depth] = (structure.sectionsByDepth[depth] || 0) + 1;
          if (item.children && Array.isArray(item.children)) {
            traverse(item.children, depth + 1);
          }
        } else if (item.type) {
          structure.totalFields++;
          structure.fieldTypes[item.type] = (structure.fieldTypes[item.type] || 0) + 1;
        }
      });
    }
    
    traverse(sections);
    return structure;
  } catch (error) {
    return structure;
  }
}
