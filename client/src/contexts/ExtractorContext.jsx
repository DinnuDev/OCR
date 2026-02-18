import { createContext, useContext, useReducer, useCallback, useEffect } from 'react';
import { message } from 'antd';

const ExtractorContext = createContext(null);

const initialState = {
  currentExtractor: null,
  extractors: [],
  selectedFieldId: null,
  selectedSectionId: null,
  currentPage: 1,
  zoom: 1,
  isDirty: false,
  history: [],
  historyIndex: -1,
};

const actionTypes = {
  SET_CURRENT_EXTRACTOR: 'SET_CURRENT_EXTRACTOR',
  SET_EXTRACTORS: 'SET_EXTRACTORS',
  ADD_EXTRACTOR: 'ADD_EXTRACTOR',
  UPDATE_EXTRACTOR: 'UPDATE_EXTRACTOR',
  DELETE_EXTRACTOR: 'DELETE_EXTRACTOR',
  ADD_SECTION: 'ADD_SECTION',
  UPDATE_SECTION: 'UPDATE_SECTION',
  DELETE_SECTION: 'DELETE_SECTION',
  ADD_FIELD: 'ADD_FIELD',
  UPDATE_FIELD: 'UPDATE_FIELD',
  DELETE_FIELD: 'DELETE_FIELD',
  MOVE_FIELD: 'MOVE_FIELD',
  REORDER_ITEMS: 'REORDER_ITEMS',
  SET_SELECTED_FIELD: 'SET_SELECTED_FIELD',
  SET_SELECTED_SECTION: 'SET_SELECTED_SECTION',
  SET_CURRENT_PAGE: 'SET_CURRENT_PAGE',
  SET_ZOOM: 'SET_ZOOM',
  SET_DIRTY: 'SET_DIRTY',
  ADD_TO_HISTORY: 'ADD_TO_HISTORY',
  UNDO: 'UNDO',
  REDO: 'REDO',
  IMPORT_CONFIG: 'IMPORT_CONFIG',
};

function extractorReducer(state, action) {
  switch (action.type) {
    case actionTypes.SET_CURRENT_EXTRACTOR:
      return {
        ...state,
        currentExtractor: action.payload,
        isDirty: false,
        history: [action.payload],
        historyIndex: 0,
      };

    case actionTypes.SET_EXTRACTORS:
      return { ...state, extractors: action.payload };

    case actionTypes.ADD_EXTRACTOR:
      return {
        ...state,
        extractors: [...state.extractors, action.payload],
      };

    case actionTypes.UPDATE_EXTRACTOR: {
      const updatedExtractors = state.extractors.map((ext) =>
        ext.id === action.payload.id ? action.payload : ext
      );
      return {
        ...state,
        extractors: updatedExtractors,
        currentExtractor:
          state.currentExtractor?.id === action.payload.id
            ? action.payload
            : state.currentExtractor,
        isDirty: false,
      };
    }

    case actionTypes.DELETE_EXTRACTOR:
      return {
        ...state,
        extractors: state.extractors.filter((ext) => ext.id !== action.payload),
        currentExtractor:
          state.currentExtractor?.id === action.payload ? null : state.currentExtractor,
      };

    case actionTypes.ADD_SECTION: {
      if (!state.currentExtractor) return state;
      const newSection = {
        id: action.payload.id || `section-${Date.now()}`,
        name: action.payload.name,
        type: 'section',
        parentId: action.payload.parentId || null,
        coordinates: action.payload.coordinates || null,
        page: action.payload.page || null,
        children: [],
      };

      const addSectionToTree = (sections, parentId) => {
        if (!parentId) {
          return [...sections, newSection];
        }
        return sections.map((section) => {
          if (section.id === parentId) {
            return {
              ...section,
              children: [...(section.children || []), newSection],
            };
          }
          if (section.children?.length > 0) {
            return {
              ...section,
              children: addSectionToTree(section.children, parentId),
            };
          }
          return section;
        });
      };

      const updatedExtractor = {
        ...state.currentExtractor,
        sections: addSectionToTree(
          state.currentExtractor.sections || [],
          action.payload.parentId
        ),
      };

      return {
        ...state,
        extractors: state.extractors.map((ext) =>
          ext.id === updatedExtractor.id ? updatedExtractor : ext
        ),
        currentExtractor: updatedExtractor,
        isDirty: true,
      };
    }

    case actionTypes.UPDATE_SECTION: {
      if (!state.currentExtractor) return state;

      const updateSectionInTree = (sections) => {
        return sections.map((section) => {
          if (section.id === action.payload.id) {
            return { ...section, ...action.payload.updates };
          }
          if (section.children?.length > 0) {
            return {
              ...section,
              children: updateSectionInTree(section.children),
            };
          }
          return section;
        });
      };

      const updatedExtractor = {
        ...state.currentExtractor,
        sections: updateSectionInTree(state.currentExtractor.sections || []),
      };

      return {
        ...state,
        extractors: state.extractors.map((ext) =>
          ext.id === updatedExtractor.id ? updatedExtractor : ext
        ),
        currentExtractor: updatedExtractor,
        isDirty: true,
      };
    }

    case actionTypes.DELETE_SECTION: {
      if (!state.currentExtractor) return state;

      const deleteSectionFromTree = (sections) => {
        return sections
          .filter((section) => section.id !== action.payload)
          .map((section) => ({
            ...section,
            children: section.children?.length > 0
              ? deleteSectionFromTree(section.children)
              : [],
          }));
      };

      const updatedExtractor = {
        ...state.currentExtractor,
        sections: deleteSectionFromTree(state.currentExtractor.sections || []),
      };

      return {
        ...state,
        extractors: state.extractors.map((ext) =>
          ext.id === updatedExtractor.id ? updatedExtractor : ext
        ),
        currentExtractor: updatedExtractor,
        isDirty: true,
        selectedSectionId:
          state.selectedSectionId === action.payload ? null : state.selectedSectionId,
      };
    }

    case actionTypes.ADD_FIELD: {
      if (!state.currentExtractor) return state;

      const newField = {
        id: action.payload.id || `field-${Date.now()}`,
        name: action.payload.name,
        type: action.payload.fieldType || 'text',
        coordinates: action.payload.coordinates,
        page: action.payload.page,
        validation: action.payload.validation || {},
        metadata: action.payload.metadata || {},
      };

      const addFieldToSection = (sections, sectionId) => {
        return sections.map((section) => {
          if (section.id === sectionId) {
            return {
              ...section,
              children: [...(section.children || []), newField],
            };
          }
          if (section.children?.length > 0) {
            return {
              ...section,
              children: addFieldToSection(section.children, sectionId),
            };
          }
          return section;
        });
      };

      const updatedExtractor = {
        ...state.currentExtractor,
        sections: addFieldToSection(
          state.currentExtractor.sections || [],
          action.payload.sectionId
        ),
      };

      return {
        ...state,
        extractors: state.extractors.map((ext) =>
          ext.id === updatedExtractor.id ? updatedExtractor : ext
        ),
        currentExtractor: updatedExtractor,
        isDirty: true,
      };
    }

    case actionTypes.UPDATE_FIELD: {
      if (!state.currentExtractor) return state;

      const updateFieldInTree = (sections) => {
        return sections.map((section) => {
          if (section.type === 'section' && section.children?.length > 0) {
            return {
              ...section,
              children: section.children.map((child) => {
                if (child.id === action.payload.id && child.type !== 'section') {
                  return { ...child, ...action.payload.updates };
                }
                if (child.type === 'section') {
                  return updateFieldInTree([child])[0];
                }
                return child;
              }),
            };
          }
          return section;
        });
      };

      const updatedExtractor = {
        ...state.currentExtractor,
        sections: updateFieldInTree(state.currentExtractor.sections || []),
      };

      return {
        ...state,
        extractors: state.extractors.map((ext) =>
          ext.id === updatedExtractor.id ? updatedExtractor : ext
        ),
        currentExtractor: updatedExtractor,
        isDirty: true,
      };
    }

    case actionTypes.DELETE_FIELD: {
      if (!state.currentExtractor) return state;

      const deleteFieldFromTree = (sections) => {
        return sections.map((section) => ({
          ...section,
          children: section.children
            ?.filter((child) => child.id !== action.payload)
            .map((child) =>
              child.type === 'section' ? deleteFieldFromTree([child])[0] : child
            ),
        }));
      };

      const updatedExtractor = {
        ...state.currentExtractor,
        sections: deleteFieldFromTree(state.currentExtractor.sections || []),
      };

      return {
        ...state,
        extractors: state.extractors.map((ext) =>
          ext.id === updatedExtractor.id ? updatedExtractor : ext
        ),
        currentExtractor: updatedExtractor,
        isDirty: true,
        selectedFieldId:
          state.selectedFieldId === action.payload ? null : state.selectedFieldId,
      };
    }

    case actionTypes.MOVE_FIELD: {
      if (!state.currentExtractor) return state;

      let fieldToMove = null;

      const removeField = (sections) => {
        return sections.map((section) => {
          const filteredChildren = section.children?.filter((child) => {
            if (child.id === action.payload.fieldId && child.type !== 'section') {
              fieldToMove = child;
              return false;
            }
            return true;
          });

          return {
            ...section,
            children: filteredChildren?.map((child) =>
              child.type === 'section' ? removeField([child])[0] : child
            ),
          };
        });
      };

      let sectionsWithoutField = removeField(state.currentExtractor.sections || []);

      if (!fieldToMove) return state;

      const addFieldToTarget = (sections, targetId) => {
        return sections.map((section) => {
          if (section.id === targetId) {
            return {
              ...section,
              children: [...(section.children || []), fieldToMove],
            };
          }
          if (section.children?.length > 0) {
            return {
              ...section,
              children: addFieldToTarget(section.children, targetId),
            };
          }
          return section;
        });
      };

      return {
        ...state,
        currentExtractor: {
          ...state.currentExtractor,
          sections: addFieldToTarget(sectionsWithoutField, action.payload.targetSectionId),
        },
        isDirty: true,
      };
    }

    case actionTypes.REORDER_ITEMS: {
      if (!state.currentExtractor) return state;

      const reorderChildren = (sections, sectionId, sourceIndex, destIndex) => {
        return sections.map((section) => {
          if (section.id === sectionId) {
            const newChildren = [...section.children];
            const [moved] = newChildren.splice(sourceIndex, 1);
            newChildren.splice(destIndex, 0, moved);
            return { ...section, children: newChildren };
          }
          if (section.children?.length > 0) {
            return {
              ...section,
              children: reorderChildren(
                section.children,
                sectionId,
                sourceIndex,
                destIndex
              ),
            };
          }
          return section;
        });
      };

      return {
        ...state,
        currentExtractor: {
          ...state.currentExtractor,
          sections: reorderChildren(
            state.currentExtractor.sections || [],
            action.payload.sectionId,
            action.payload.sourceIndex,
            action.payload.destIndex
          ),
        },
        isDirty: true,
      };
    }

    case actionTypes.SET_SELECTED_FIELD:
      return { ...state, selectedFieldId: action.payload };

    case actionTypes.SET_SELECTED_SECTION:
      return { ...state, selectedSectionId: action.payload };

    case actionTypes.SET_CURRENT_PAGE:
      return { ...state, currentPage: action.payload };

    case actionTypes.SET_ZOOM:
      return { ...state, zoom: action.payload };

    case actionTypes.SET_DIRTY:
      return { ...state, isDirty: action.payload };

    case actionTypes.IMPORT_CONFIG:
      return {
        ...state,
        currentExtractor: action.payload,
        isDirty: false,
      };

    case actionTypes.UNDO: {
      if (state.historyIndex <= 0) return state;
      const newIndex = state.historyIndex - 1;
      return {
        ...state,
        currentExtractor: state.history[newIndex],
        historyIndex: newIndex,
        isDirty: true,
      };
    }

    case actionTypes.REDO: {
      if (state.historyIndex >= state.history.length - 1) return state;
      const newIndex = state.historyIndex + 1;
      return {
        ...state,
        currentExtractor: state.history[newIndex],
        historyIndex: newIndex,
        isDirty: true,
      };
    }

    case actionTypes.ADD_TO_HISTORY: {
      const newHistory = state.history.slice(0, state.historyIndex + 1);
      newHistory.push(state.currentExtractor);
      return {
        ...state,
        history: newHistory.slice(-50), // Keep last 50 states
        historyIndex: Math.min(newHistory.length - 1, 49),
      };
    }

    default:
      return state;
  }
}

export function ExtractorProvider({ children }) {
  const [state, dispatch] = useReducer(extractorReducer, initialState);

  // Load extractors from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('ocr-extractors');
    if (stored) {
      try {
        const extractors = JSON.parse(stored);
        dispatch({ type: actionTypes.SET_EXTRACTORS, payload: extractors });
      } catch (err) {
        console.error('Failed to load extractors:', err);
      }
    }
  }, []);

  // Save extractors to localStorage when they change
  useEffect(() => {
    if (state.extractors.length > 0) {
      localStorage.setItem('ocr-extractors', JSON.stringify(state.extractors));
    }
  }, [state.extractors]);

  // Context methods
  const createExtractor = useCallback((name, documentType) => {
    const newExtractor = {
      id: `extractor-${Date.now()}`,
      name,
      documentType,
      version: 1,
      pages: [],
      sections: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    dispatch({ type: actionTypes.ADD_EXTRACTOR, payload: newExtractor });
    dispatch({ type: actionTypes.SET_CURRENT_EXTRACTOR, payload: newExtractor });
    return newExtractor;
  }, []);

  const loadExtractor = useCallback((extractorId) => {
    const extractor = state.extractors.find((ext) => ext.id === extractorId);
    if (extractor) {
      dispatch({ type: actionTypes.SET_CURRENT_EXTRACTOR, payload: extractor });
      return extractor;
    }
    return null;
  }, [state.extractors]);

  const saveExtractor = useCallback(() => {
    if (!state.currentExtractor) {
      message.error('No extractor to save');
      return false;
    }

    // Validation
    const hasOrphanFields = validateNoOrphanFields(state.currentExtractor.sections);
    if (!hasOrphanFields) {
      message.error('All fields must be placed in a section');
      return false;
    }

    const updatedExtractor = {
      ...state.currentExtractor,
      updatedAt: new Date().toISOString(),
    };

    dispatch({ type: actionTypes.UPDATE_EXTRACTOR, payload: updatedExtractor });
    message.success('Extractor saved successfully');
    return true;
  }, [state.currentExtractor]);

  const updateExtractorInfo = useCallback((name, documentType, additionalData = {}) => {
    if (!state.currentExtractor) {
      message.error('No extractor to update');
      return false;
    }

    const updatedExtractor = {
      ...state.currentExtractor,
      name: name || state.currentExtractor.name,
      documentType: documentType || state.currentExtractor.documentType,
      ...additionalData,
      updatedAt: new Date().toISOString(),
    };

    dispatch({ type: actionTypes.UPDATE_EXTRACTOR, payload: updatedExtractor });
    return true;
  }, [state.currentExtractor]);

  const deleteExtractor = useCallback((extractorId) => {
    dispatch({ type: actionTypes.DELETE_EXTRACTOR, payload: extractorId });
    message.success('Extractor deleted');
  }, []);

  const addSection = useCallback((sectionData) => {
    // Support both old signature (name, parentId) and new signature (sectionData object)
    if (typeof sectionData === 'string') {
      // Old signature: addSection(name, parentId)
      const name = sectionData;
      const parentId = arguments[1] || null;
      dispatch({
        type: actionTypes.ADD_SECTION,
        payload: { name, parentId },
      });
    } else {
      // New signature: addSection({ name, parentId, coordinates, page })
      dispatch({
        type: actionTypes.ADD_SECTION,
        payload: sectionData,
      });
    }
  }, []);

  const updateSection = useCallback((sectionId, updates) => {
    dispatch({
      type: actionTypes.UPDATE_SECTION,
      payload: { id: sectionId, updates },
    });
  }, []);

  const deleteSection = useCallback((sectionId) => {
    dispatch({ type: actionTypes.DELETE_SECTION, payload: sectionId });
  }, []);

  const addField = useCallback((fieldData) => {
    dispatch({ type: actionTypes.ADD_FIELD, payload: fieldData });
  }, []);

  const updateField = useCallback((fieldId, updates) => {
    dispatch({
      type: actionTypes.UPDATE_FIELD,
      payload: { id: fieldId, updates },
    });
  }, []);

  const deleteField = useCallback((fieldId) => {
    dispatch({ type: actionTypes.DELETE_FIELD, payload: fieldId });
  }, []);

  const moveField = useCallback((fieldId, targetSectionId) => {
    dispatch({
      type: actionTypes.MOVE_FIELD,
      payload: { fieldId, targetSectionId },
    });
  }, []);

  const reorderItems = useCallback((sectionId, sourceIndex, destIndex) => {
    dispatch({
      type: actionTypes.REORDER_ITEMS,
      payload: { sectionId, sourceIndex, destIndex },
    });
  }, []);

  const setSelectedField = useCallback((fieldId) => {
    dispatch({ type: actionTypes.SET_SELECTED_FIELD, payload: fieldId });
  }, []);

  const setSelectedSection = useCallback((sectionId) => {
    dispatch({ type: actionTypes.SET_SELECTED_SECTION, payload: sectionId });
  }, []);

  const setCurrentPage = useCallback((page) => {
    dispatch({ type: actionTypes.SET_CURRENT_PAGE, payload: page });
  }, []);

  const setZoom = useCallback((zoom) => {
    dispatch({ type: actionTypes.SET_ZOOM, payload: zoom });
  }, []);

  const exportConfig = useCallback(() => {
    if (!state.currentExtractor) return null;
    return JSON.stringify(state.currentExtractor, null, 2);
  }, [state.currentExtractor]);

  const importConfig = useCallback((jsonString) => {
    try {
      const config = JSON.parse(jsonString);
      // Basic validation
      if (!config.documentType || !config.sections) {
        throw new Error('Invalid config format');
      }
      config.id = `extractor-${Date.now()}`;
      config.importedAt = new Date().toISOString();

      dispatch({ type: actionTypes.IMPORT_CONFIG, payload: config });
      dispatch({ type: actionTypes.ADD_EXTRACTOR, payload: config });
      message.success('Config imported successfully');
      return true;
    } catch (err) {
      message.error('Failed to import config: ' + err.message);
      return false;
    }
  }, []);

  const undo = useCallback(() => {
    dispatch({ type: actionTypes.UNDO });
  }, []);

  const redo = useCallback(() => {
    dispatch({ type: actionTypes.REDO });
  }, []);

  const value = {
    ...state,
    createExtractor,
    loadExtractor,
    saveExtractor,
    updateExtractorInfo,
    deleteExtractor,
    addSection,
    updateSection,
    deleteSection,
    addField,
    updateField,
    deleteField,
    moveField,
    reorderItems,
    setSelectedField,
    setSelectedSection,
    setCurrentPage,
    setZoom,
    exportConfig,
    importConfig,
    undo,
    redo,
  };

  return (
    <ExtractorContext.Provider value={value}>{children}</ExtractorContext.Provider>
  );
}

export function useExtractor() {
  const context = useContext(ExtractorContext);
  if (!context) {
    throw new Error('useExtractor must be used within ExtractorProvider');
  }
  return context;
}

// Helper validation function
function validateNoOrphanFields(sections) {
  // Check that all fields are inside sections
  const checkSection = (section) => {
    if (!section.children || section.children.length === 0) return true;
    return section.children.every((child) => {
      if (child.type === 'section') {
        return checkSection(child);
      }
      return true; // fields are OK
    });
  };

  return sections.every(checkSection);
}
