import { useEffect, useRef, useCallback, useMemo } from 'react';
import { message } from 'antd';
import { AUTO_SAVE_INTERVAL, SHORTCUTS } from './constants.js';

export function useAutoSave(currentExtractor, isDirty, saveExtractor) {
  useEffect(() => {
    if (!currentExtractor || !isDirty || typeof saveExtractor !== 'function') return;

    const timer = setTimeout(() => {
      try {
        saveExtractor();
      } catch (error) {
      }
    }, AUTO_SAVE_INTERVAL);

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [currentExtractor, isDirty, saveExtractor]);
}

export function useUnsavedChangesPrompt(isDirty) {
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);
}

export function useKeyboardShortcuts(handlers, enabled = true) {
  const { onEscape, onSave } = handlers || {};
  
  const handleKeyDown = useCallback((e) => {
    if (!e || !e.key) return;
    
    try {
      if (e.key === SHORTCUTS.CANCEL && typeof onEscape === 'function') {
        onEscape();
      }
      
      if ((e.ctrlKey || e.metaKey) && e.key === SHORTCUTS.SAVE && typeof onSave === 'function') {
        e.preventDefault();
        onSave();
      }
    } catch (error) {
    }
  }, [onEscape, onSave]);
  
  useEffect(() => {
    if (!enabled) return;

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, handleKeyDown]);
}

export function useDocumentLoader(getDocument, updateExtractorInfo) {
  const loadDocument = useCallback(async (docId, currentExtractor, callbacks) => {
    const { setDocumentId, setDocumentUrl, setDocumentType, setTotalPages } = callbacks || {};
    
    if (!docId || typeof docId !== 'string') {
      message.error('No document ID provided');
      return false;
    }
    
    if (typeof getDocument !== 'function') {
      return false;
    }
    
    try {
      const doc = await getDocument(docId);
      
      if (!doc) {
        message.error('Document not found');
        return false;
      }
      
      if (!doc || !doc.preview) {
        message.error('Invalid document data');
        return false;
      }
      
      if (typeof setDocumentId === 'function') setDocumentId(docId);
      if (typeof setDocumentUrl === 'function') setDocumentUrl(doc.preview);
      if (typeof setDocumentType === 'function') setDocumentType(doc.type || 'unknown');
      if (typeof setTotalPages === 'function') setTotalPages(doc.pages || 1);
      
      if (currentExtractor && typeof updateExtractorInfo === 'function') {
        updateExtractorInfo(
          currentExtractor.name || 'Untitled',
          currentExtractor.documentType || 'document',
          {
            documentId: docId,
            documentUrl: doc.preview,
            documentFileType: doc.type || 'unknown',
            documentPages: doc.pages || 1,
          }
        );
      }
      
      message.success('Document loaded');
      return true;
    } catch (error) {
      message.error('Failed to load document');
      return false;
    }
  }, [getDocument, updateExtractorInfo]);
  
  return loadDocument;
}

/**
 * Hook for handling file upload
 * @param {Function} updateExtractorInfo - Function to update extractor with document info
 * @param {Object} currentExtractor - Current extractor data
 * @returns {Function} - Upload handler function
 */
export function useDocumentUpload(updateExtractorInfo, currentExtractor) {
  const handleUpload = useCallback((file, callbacks) => {
    const { setDocumentUrl, setDocumentType, setDocumentId, setTotalPages } = callbacks || {};
    
    if (!file || !(file instanceof File)) {
      message.error('No file selected');
      return false;
    }
    
    const validTypes = ['pdf', 'png', 'jpg', 'jpeg', 'tiff', 'tif'];
    const fileType = file.name ? file.name.split('.').pop()?.toLowerCase() : '';
    if (!fileType || !validTypes.includes(fileType)) {
      message.error('Unsupported file type. Please use PDF or image files.');
      return false;
    }
    
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        if (!e.target || !e.target.result) {
          message.error('Failed to read file');
          return;
        }
        
        const url = e.target.result;
        const docId = `local-${Date.now()}`;
        
        if (typeof setDocumentUrl === 'function') setDocumentUrl(url);
        if (typeof setDocumentType === 'function') setDocumentType(fileType);
        if (typeof setDocumentId === 'function') setDocumentId(docId);
        if (typeof setTotalPages === 'function') setTotalPages(1);
        
        if (currentExtractor && typeof updateExtractorInfo === 'function') {
          updateExtractorInfo(
            currentExtractor.name || 'Untitled',
            currentExtractor.documentType || 'document',
            {
              documentId: docId,
              documentUrl: url,
              documentFileType: fileType,
              documentPages: 1,
            }
          );
        }
        
        message.success(`Document loaded: ${file.name || 'document'}`);
      } catch (error) {
        message.error('Failed to process file');
      }
    };
    
    reader.onerror = (error) => {
      message.error('Failed to load document');
    };
    
    try {
      reader.readAsDataURL(file);
    } catch (error) {
      message.error('Failed to read file');
      return false;
    }
    
    return false;
  }, [updateExtractorInfo, currentExtractor]);
  
  return handleUpload;
}

export function useTemplates(storageKey = 'json-extraction-templates') {
  const loadTemplates = useCallback(() => {
    if (typeof localStorage === 'undefined') {
      return [];
    }
    
    try {
      const saved = localStorage.getItem(storageKey);
      if (!saved) return [];
      
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }, [storageKey]);
  
  const saveTemplate = useCallback((template) => {
    if (typeof localStorage === 'undefined') {
      message.error('Storage not available');
      return false;
    }
    
    if (!template || !template.name) {
      message.error('Invalid template data');
      return false;
    }
    
    try {
      const templates = loadTemplates();
      templates.push(template);
      localStorage.setItem(storageKey, JSON.stringify(templates));
      message.success(`Template "${template.name}" saved successfully`);
      return true;
    } catch (error) {
      message.error('Failed to save template');
      return false;
    }
  }, [storageKey, loadTemplates]);
  
  const deleteTemplate = useCallback((templateId) => {
    if (typeof localStorage === 'undefined') {
      message.error('Storage not available');
      return false;
    }
    
    if (!templateId) {
      message.error('Invalid template ID');
      return false;
    }
    
    try {
      const templates = loadTemplates();
      const updated = templates.filter((t) => t && t.id !== templateId);
      localStorage.setItem(storageKey, JSON.stringify(updated));
      message.success('Template deleted');
      return true;
    } catch (error) {
      message.error('Failed to delete template');
      return false;
    }
  }, [storageKey, loadTemplates]);
  
  return useMemo(() => ({
    loadTemplates,
    saveTemplate,
    deleteTemplate,
  }), [loadTemplates, saveTemplate, deleteTemplate]);
}
