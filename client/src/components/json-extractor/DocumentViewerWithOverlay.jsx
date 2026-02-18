import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Spin, Empty, Button, Input, Space, Tag, Tooltip } from 'antd';
import { FileImageOutlined, SearchOutlined, CloseCircleOutlined } from '@ant-design/icons';
import SelectionBox from './SelectionBox.jsx';
import { useExtractor } from '../../contexts/ExtractorContext.jsx';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

export default function DocumentViewerWithOverlay({
  documentUrl,
  documentId,
  documentType,
  totalPages = 1,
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
  const documentAreaRef = useRef(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newSelection, setNewSelection] = useState(null);
  const [imageDimensions, setImageDimensions] = useState({ width: 0, height: 0 });
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const startPosRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (documentUrl) {
      setLoading(true);
    }
  }, [documentUrl]);

  const selections = useMemo(() => {
    if (!currentExtractor) return [];

    const extractItems = (sections) => {
      let items = [];
      sections.forEach((section) => {
        if (section.coordinates && (!section.page || section.page === currentPage)) {
          items.push({
            ...section,
            type: 'section',
            isSectionArea: true,
          });
        }
        
        if (section.children) {
          section.children.forEach((child) => {
            if (child.type !== 'section' && child.coordinates) {
              if (!child.page || child.page === currentPage) {
                items.push({
                  ...child,
                  sectionId: section.id,
                  isSectionArea: false,
                });
              }
            } else if (child.type === 'section') {
              items = items.concat(extractItems([child]));
            }
          });
        }
      });
      return items;
    };

    return extractItems(currentExtractor.sections || []);
  }, [currentExtractor, currentPage]);

  const handleMouseDown = useCallback(
    (e) => {
      if (e.button !== 0) return;
      
      const target = e.target;
      
      const isInteractiveElement = 
        target.closest('button') ||
        target.closest('.ant-btn') ||
        target.closest('.ant-input') ||
        target.closest('.ant-dropdown') ||
        target.closest('.ant-tooltip') ||
        target.closest('[role="button"]');
      
      if (isInteractiveElement) return;

      const rect = documentAreaRef.current?.getBoundingClientRect();
      if (!rect) return;
      
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      
      if (clickX < 0 || clickY < 0 || clickX > rect.width || clickY > rect.height) {
        return;
      }
      
      const x = clickX / zoom;
      const y = clickY / zoom;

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

      const rect = documentAreaRef.current?.getBoundingClientRect();
      if (!rect) return;
      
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
    if (isCreating && newSelection && newSelection.width > 5 && newSelection.height > 5) {
      let parentSectionId = null;
      
      for (const item of selections) {
        if (item.type === 'section' && item.isSectionArea && item.coordinates) {
          const sec = item.coordinates;
          const sel = newSelection;
          
          if (!sec || !sel || 
              typeof sec.x !== 'number' || typeof sec.y !== 'number' ||
              typeof sec.width !== 'number' || typeof sec.height !== 'number' ||
              typeof sel.x !== 'number' || typeof sel.y !== 'number' ||
              typeof sel.width !== 'number' || typeof sel.height !== 'number') {
            continue;
          }
          
          const isWithin = 
            sel.x >= sec.x &&
            sel.y >= sec.y &&
            (sel.x + sel.width) <= (sec.x + sec.width) &&
            (sel.y + sel.height) <= (sec.y + sec.height);
          
          if (isWithin) {
            parentSectionId = item.id;
            break;
          }
        }
      }
      
      onSelectionComplete?.({
        ...newSelection,
        parentSectionId,
      });
    }
    setIsCreating(false);
    setNewSelection(null);
  }, [isCreating, newSelection, onSelectionComplete, selections]);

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
      if (!selection || !selection.id) {
        return;
      }
      
      if (typeof selection.x !== 'number' || typeof selection.y !== 'number' ||
          typeof selection.width !== 'number' || typeof selection.height !== 'number') {
        return;
      }
      
      updateField(selection.id, {
        coordinates: {
          x: selection.x,
          y: selection.y,
          width: selection.width,
          height: selection.height,
        },
      });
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

  const handlePdfLoadSuccess = (pdf) => {
    setLoading(false);
  };

  const handlePageLoadSuccess = (page) => {
    const { width, height } = page.getViewport({ scale: 1 });
    setImageDimensions({ width, height });
  };

  const isPdf = documentType === 'pdf' || documentUrl?.toLowerCase().endsWith('.pdf');

  const filteredSelections = useMemo(() => {
    if (!searchQuery.trim()) return selections;
    const query = searchQuery.toLowerCase();
    return selections.filter(sel => 
      sel.name?.toLowerCase().includes(query) || 
      sel.type?.toLowerCase().includes(query)
    );
  }, [selections, searchQuery]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: '#f5f5f5',
      }}
    >
      {/* Search Bar */}
      {documentUrl && (
        <div style={{ 
          padding: '12px 20px', 
          backgroundColor: '#fff',
          borderBottom: '1px solid #f0f0f0',
          boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
        }}>
          <Space.Compact style={{ width: '100%', maxWidth: '400px' }}>
            <Input
              placeholder="Search fields or sections..."
              prefix={<SearchOutlined style={{ color: '#999' }} />}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              allowClear
              onClear={() => setSearchQuery('')}
            />
            {searchQuery && filteredSelections.length > 0 && (
              <Tooltip title={`${filteredSelections.length} matched`}>
                <Tag color="blue" style={{ margin: 0, borderRadius: '0 6px 6px 0' }}>
                  {filteredSelections.length}
                </Tag>
              </Tooltip>
            )}
          </Space.Compact>
        </div>
      )}

      {/* Document Area */}
      <div
        ref={containerRef}
        style={{
          position: 'relative',
          flex: 1,
          overflow: 'auto',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
          padding: '20px',
        }}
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
          ref={documentAreaRef}
          onMouseDown={handleMouseDown}
          style={{
            position: 'relative',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
            backgroundColor: '#fff',
            cursor: 'crosshair',
          }}
        >
          {isPdf ? (
            <Document
              file={documentUrl}
              onLoadSuccess={handlePdfLoadSuccess}
              loading={<Spin size="large" />}
            >
              <Page
                pageNumber={currentPage}
                scale={zoom}
                onLoadSuccess={handlePageLoadSuccess}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                className="document-image"
              />
            </Document>
          ) : (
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
          )}

          {/* Existing Selections */}
          {(searchQuery ? filteredSelections : selections).map((selection) => (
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
              isSectionArea={selection.isSectionArea || false}
              isHighlighted={
                searchQuery &&
                (selection.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  selection.type?.toLowerCase().includes(searchQuery.toLowerCase()))
              }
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
                backgroundColor: 'rgba(24, 144, 255, 0.15)',
                pointerEvents: 'none',
                boxShadow: '0 0 0 1px rgba(24, 144, 255, 0.3)',
              }}
            />
          )}

          {/* Helper Overlay */}
          {!isCreating && selections.length === 0 && !searchQuery && (
            <div
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                textAlign: 'center',
                pointerEvents: 'none',
                backgroundColor: 'rgba(255, 255, 255, 0.95)',
                padding: '24px 32px',
                borderRadius: '8px',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
                border: '2px dashed #d9d9d9',
              }}
            >
              <div style={{ fontSize: '48px', marginBottom: '12px' }}>🖱️</div>
              <div style={{ fontSize: '16px', fontWeight: 500, marginBottom: '8px', color: '#262626' }}>
                Click and drag to select an area
              </div>
              <div style={{ fontSize: '13px', color: '#8c8c8c' }}>
                Create sections to group content or fields to extract data
              </div>
            </div>
          )}
        </div>
      ) : (
        <Empty
          image={<FileImageOutlined style={{ fontSize: 80, color: '#d9d9d9' }} />}
          description={
            <div>
              <p style={{ fontSize: '16px', fontWeight: 500, marginBottom: 4 }}>
                No Document Loaded
              </p>
              <p style={{ fontSize: '14px', color: '#999' }}>
                Upload a document or select from Documents page to start building your extractor
              </p>
            </div>
          }
          style={{ marginTop: '20%' }}
        />
      )}
      </div>
    </div>
  );
}
