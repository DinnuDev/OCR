import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Spin } from 'antd';
import SelectionBox from './SelectionBox.jsx';
import { useExtractor } from '../../contexts/ExtractorContext.jsx';

export default function DocumentViewerWithOverlay({
  documentUrl,
  onSelectionComplete,
}) {
  const {
    currentExtractor,
    selectedFieldId,
    currentPage,
    zoom,
    setSelectedField,
    updateField,
    deleteField,
  } = useExtractor();

  const containerRef = useRef(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newSelection, setNewSelection] = useState(null);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const [loading, setLoading] = useState(true);
  const startPosRef = useRef({ x: 0, y: 0 });

  // Extract all fields with coordinates from current extractor
  const selections = useMemo(() => {
    if (!currentExtractor) return [];

    const extractFields = (sections) => {
      let fields = [];
      sections.forEach((section) => {
        if (section.children) {
          section.children.forEach((child) => {
            if (child.type !== 'section' && child.coordinates) {
              if (!child.page || child.page === currentPage) {
                fields.push({
                  ...child,
                  sectionId: section.id,
                });
              }
            } else if (child.type === 'section') {
              fields = fields.concat(extractFields([child]));
            }
          });
        }
      });
      return fields;
    };

    return extractFields(currentExtractor.sections || []);
  }, [currentExtractor, currentPage]);

  const handleMouseDown = useCallback(
    (e) => {
      if (e.button !== 0) return; // Only left click
      if (e.target !== containerRef.current?.querySelector('.document-image')) return;

      const rect = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - rect.left) / zoom;
      const y = (e.clientY - rect.top) / zoom;

      startPosRef.current = { x, y };
      setIsCreating(true);
      setNewSelection({
        x,
        y,
        width: 0,
        height: 0,
        page: currentPage,
      });
      setSelectedField(null);
    },
    [zoom, currentPage, setSelectedField]
  );

  const handleMouseMove = useCallback(
    (e) => {
      if (!isCreating) return;

      const rect = containerRef.current.getBoundingClientRect();
      const currentX = (e.clientX - rect.left) / zoom;
      const currentY = (e.clientY - rect.top) / zoom;

      const x = Math.min(startPosRef.current.x, currentX);
      const y = Math.min(startPosRef.current.y, currentY);
      const width = Math.abs(currentX - startPosRef.current.x);
      const height = Math.abs(currentY - startPosRef.current.y);

      setNewSelection({
        x,
        y,
        width,
        height,
        page: currentPage,
      });
    },
    [isCreating, zoom, currentPage]
  );

  const handleMouseUp = useCallback(() => {
    if (isCreating && newSelection && newSelection.width > 10 && newSelection.height > 10) {
      // Valid selection
      onSelectionComplete?.(newSelection);
    }
    setIsCreating(false);
    setNewSelection(null);
  }, [isCreating, newSelection, onSelectionComplete]);

  useEffect(() => {
    if (isCreating) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isCreating, handleMouseMove, handleMouseUp]);

  const handleSelectionUpdate = useCallback(
    (selection) => {
      if (selection.id) {
        updateField(selection.id, {
          coordinates: {
            x: selection.x,
            y: selection.y,
            width: selection.width,
            height: selection.height,
          },
        });
      }
    },
    [updateField]
  );

  const handleSelectionDelete = useCallback(
    (selectionId) => {
      deleteField(selectionId);
    },
    [deleteField]
  );

  const handleToggleLock = useCallback(
    (selection) => {
      updateField(selection.id, {
        locked: !selection.locked,
      });
    },
    [updateField]
  );

  const handleImageLoad = (e) => {
    setImageDimensions({
      width: e.target.naturalWidth,
      height: e.target.naturalHeight,
    });
    setLoading(false);
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'auto',
        backgroundColor: '#f5f5f5',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: '20px',
      }}
      onMouseDown={handleMouseDown}
    >
      {loading && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
          }}
        >
          <Spin size="large" tip="Loading document..." />
        </div>
      )}

      {documentUrl ? (
        <div
          style={{
            position: 'relative',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
            backgroundColor: '#fff',
          }}
        >
          <img
            src={documentUrl}
            alt="Document"
            className="document-image"
            style={{
              display: 'block',
              width: `${imageDimensions.width * zoom}px`,
              height: `${imageDimensions.height * zoom}px`,
              maxWidth: 'none',
              userSelect: 'none',
              pointerEvents: 'auto',
            }}
            onLoad={handleImageLoad}
            draggable={false}
          />

          {/* Existing Selections */}
          {selections.map((selection) => (
            <SelectionBox
              key={selection.id}
              selection={{
                ...selection,
                x: selection.coordinates.x,
                y: selection.coordinates.y,
                width: selection.coordinates.width,
                height: selection.coordinates.height,
                label: selection.name,
              }}
              zoom={zoom}
              isSelected={selectedFieldId === selection.id}
              locked={selection.locked}
              onUpdate={(updated) =>
                handleSelectionUpdate({
                  ...selection,
                  ...updated,
                })
              }
              onDelete={() => handleSelectionDelete(selection.id)}
              onClick={() => setSelectedField(selection.id)}
              onToggleLock={() => handleToggleLock(selection)}
            />
          ))}

          {/* New Selection Being Created */}
          {newSelection && newSelection.width > 0 && newSelection.height > 0 && (
            <div
              style={{
                position: 'absolute',
                left: `${newSelection.x * zoom}px`,
                top: `${newSelection.y * zoom}px`,
                width: `${newSelection.width * zoom}px`,
                height: `${newSelection.height * zoom}px`,
                border: '2px dashed #1890ff',
                backgroundColor: 'rgba(24, 144, 255, 0.1)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
      ) : (
        <div
          style={{
            textAlign: 'center',
            color: '#999',
            padding: '40px',
          }}
        >
          <p>No document loaded</p>
          <p style={{ fontSize: '14px' }}>Please select a document to begin</p>
        </div>
      )}
    </div>
  );
}
