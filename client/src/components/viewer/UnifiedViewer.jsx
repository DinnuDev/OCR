import { FileUnknownOutlined } from "@ant-design/icons";
import { Empty, Spin } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import AnnotationLayer from "./AnnotationLayer.jsx";
import SearchPanel from "./SearchPanel.jsx";
import TextSelectionLayer from "./TextSelectionLayer.jsx";
import ThumbnailSidebar from "./ThumbnailSidebar.jsx";
import ViewerToolbar from "./ViewerToolbar.jsx";
import FallbackRenderer from "./renderers/FallbackRenderer.jsx";
import ImageRenderer from "./renderers/ImageRenderer.jsx";
import OfficeRenderer from "./renderers/OfficeRenderer.jsx";
import PdfRenderer from "./renderers/PdfRenderer.jsx";
import TiffRenderer from "./renderers/TiffRenderer.jsx";

const RENDERERS = {
  pdf: PdfRenderer,
  png: ImageRenderer,
  jpg: ImageRenderer,
  jpeg: ImageRenderer,
  gif: ImageRenderer,
  webp: ImageRenderer,
  tiff: TiffRenderer,
  tif: TiffRenderer,
  docx: OfficeRenderer,
  doc: OfficeRenderer,
  xlsx: OfficeRenderer,
  xls: OfficeRenderer,
  pptx: OfficeRenderer,
  ppt: OfficeRenderer,
};

export default function UnifiedViewer({
  file,
  fileType,
  documentId,
  onTextExtracted,
  onTextSelected,
  ocrText = "",
  highlightText = null,
  highlightVersion = 0,
  showThumbnails = true,
  showAnnotations = true,
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scale, setScale] = useState(1.0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [annotationMode, setAnnotationMode] = useState(null);
  const [thumbnailsVisible, setThumbnailsVisible] = useState(showThumbnails);
  const [pageDimensions, setPageDimensions] = useState({ width: 0, height: 0 });

  const contentRef = useRef(null);
  const rendererRef = useRef(null);

  // Determine file type from extension or provided type
  const getFileType = useCallback(() => {
    if (fileType) return fileType.toLowerCase();
    if (typeof file === "string") {
      const ext = file.split(".").pop()?.toLowerCase();
      return ext || "unknown";
    }
    if (file instanceof File) {
      const ext = file.name.split(".").pop()?.toLowerCase();
      return ext || "unknown";
    }
    return "unknown";
  }, [file, fileType]);

  const type = getFileType();
  const Renderer = RENDERERS[type] || FallbackRenderer;

  // Zoom controls
  const handleZoomIn = () => setScale((s) => Math.min(s + 0.25, 4));
  const handleZoomOut = () => setScale((s) => Math.max(s - 0.25, 0.25));
  const handleZoomReset = () => setScale(1);
  const handleFitWidth = () => {
    if (contentRef.current && pageDimensions.width) {
      const containerWidth = contentRef.current.clientWidth - 48;
      setScale(containerWidth / pageDimensions.width);
    }
  };
  const handleFitPage = () => {
    if (contentRef.current && pageDimensions.height) {
      const containerHeight = contentRef.current.clientHeight - 48;
      const containerWidth = contentRef.current.clientWidth - 48;
      const scaleH = containerHeight / pageDimensions.height;
      const scaleW = containerWidth / pageDimensions.width;
      setScale(Math.min(scaleH, scaleW));
    }
  };

  // Page navigation
  const handlePageChange = (page) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  const handlePrevPage = () => handlePageChange(currentPage - 1);
  const handleNextPage = () => handlePageChange(currentPage + 1);

  // Rotation
  const handleRotate = () => setRotation((r) => (r + 90) % 360);

  // Document loaded callback
  const handleDocumentLoad = useCallback(({ numPages, width, height }) => {
    // Total-page notification arrives before dimensions (width/height = 0)
    if (numPages) setTotalPages(numPages);
    // Clear loading only once we have actual page dimensions
    if (width && height) {
      setPageDimensions({ width, height });
      setLoading(false);
    }
  }, []);

  // Error callback
  const handleError = useCallback((err) => {
    setLoading(false);
    setError(err.message || "Failed to load document");
  }, []);

  // Text extraction callback (for search)
  const handleTextExtract = useCallback(
    (text, pageNum) => {
      if (onTextExtracted) {
        onTextExtracted(text, pageNum);
      }
    },
    [onTextExtracted],
  );

  // Search
  const handleSearch = useCallback((query) => {
    // Search is handled by the renderer
    if (rendererRef.current?.search) {
      const results = rendererRef.current.search(query);
      setSearchResults(results);
    }
  }, []);

  const handleSearchResultClick = useCallback((pageNum) => {
    setCurrentPage(pageNum);
    setShowSearch(false);
  }, []);

  // Auto-navigate to the first page containing the highlighted value.
  // Depends on highlightVersion so re-clicking the same field always re-navigates
  // even when highlightText hasn't changed (e.g. user scrolled away and clicked again).
  useEffect(() => {
    if (!highlightText?.trim()) return;

    const navigateTo = (tc) => {
      const lq = highlightText.toLowerCase();
      const entry = Object.entries(tc).find(([, t]) =>
        t.toLowerCase().includes(lq)
      );
      if (entry) setCurrentPage(Number(entry[0]));
    };

    const tc = rendererRef.current?.getTextContent?.();
    if (tc && Object.keys(tc).length > 0) {
      navigateTo(tc);
    } else {
      // Text not yet extracted for any page — pull all pages then navigate
      rendererRef.current?.extractAllText?.().then(() => {
        // textContentRef is always current, so getTextContent() is fresh here
        const tc2 = rendererRef.current?.getTextContent?.();
        if (tc2 && Object.keys(tc2).length > 0) navigateTo(tc2);
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightText, highlightVersion]);

  // After page change + highlight: scroll the highlight mark into view
  useEffect(() => {
    if (!highlightText?.trim()) return;
    const timer = setTimeout(() => {
      const mark = contentRef.current?.querySelector("mark.pdf-text-highlight");
      if (mark) mark.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 400);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, highlightText, highlightVersion]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")
        return;

      switch (e.key) {
        case "ArrowLeft":
        case "PageUp":
          e.preventDefault();
          handlePrevPage();
          break;
        case "ArrowRight":
        case "PageDown":
          e.preventDefault();
          handleNextPage();
          break;
        case "+":
        case "=":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            handleZoomIn();
          }
          break;
        case "-":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            handleZoomOut();
          }
          break;
        case "0":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            handleZoomReset();
          }
          break;
        case "f":
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setShowSearch((s) => !s);
          }
          break;
        case "Escape":
          setShowSearch(false);
          setAnnotationMode(null);
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, totalPages]);

  if (!file) {
    return (
      <div className="viewer-main">
        <Empty
          image={
            <FileUnknownOutlined style={{ fontSize: 64, color: "#d9d9d9" }} />
          }
          description="No document selected"
        />
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
      {/* Thumbnail Sidebar */}
      {thumbnailsVisible && totalPages > 1 && (
        <ThumbnailSidebar
          file={file}
          fileType={type}
          totalPages={totalPages}
          currentPage={currentPage}
          onPageSelect={handlePageChange}
          scale={0.2}
        />
      )}

      {/* Main Viewer */}
      <div
        className="viewer-main"
        style={{ flex: 1, display: "flex", flexDirection: "column" }}
      >
        <ViewerToolbar
          scale={scale}
          currentPage={currentPage}
          totalPages={totalPages}
          rotation={rotation}
          annotationMode={annotationMode}
          thumbnailsVisible={thumbnailsVisible}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onZoomReset={handleZoomReset}
          onFitWidth={handleFitWidth}
          onFitPage={handleFitPage}
          onScaleChange={setScale}
          onPageChange={handlePageChange}
          onPrevPage={handlePrevPage}
          onNextPage={handleNextPage}
          onRotate={handleRotate}
          onToggleSearch={() => setShowSearch((s) => !s)}
          onToggleThumbnails={() => setThumbnailsVisible((v) => !v)}
          onAnnotationModeChange={setAnnotationMode}
        />

        <div className="viewer-content" ref={contentRef}>
          {loading && (
            <div className="loading-overlay">
              <Spin size="large" tip="Loading document..." />
            </div>
          )}

          {error && (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={error} />
          )}

          {!error && (
            <div
              className="viewer-document"
              style={{
                transform: `rotate(${rotation}deg)`,
                transition: "transform 0.3s ease",
              }}
            >
              <Renderer
                ref={rendererRef}
                file={file}
                page={currentPage}
                scale={scale}
                onLoad={handleDocumentLoad}
                onError={handleError}
                onTextExtract={handleTextExtract}
                highlightText={highlightText}
              />

              {showAnnotations && annotationMode && (
                <AnnotationLayer
                  width={pageDimensions.width * scale}
                  height={pageDimensions.height * scale}
                  mode={annotationMode}
                  documentId={documentId}
                  pageNumber={currentPage}
                />
              )}

              {/* Text Selection Layer for area selection and highlighting */}
              {(annotationMode === "select" ||
                annotationMode === "highlight") && (
                <TextSelectionLayer
                  width={pageDimensions.width * scale}
                  height={pageDimensions.height * scale}
                  mode={annotationMode}
                  onTextSelected={onTextSelected}
                  ocrText={ocrText}
                  pageNumber={currentPage}
                />
              )}
            </div>
          )}

          {showSearch && (
            <SearchPanel
              onSearch={handleSearch}
              results={searchResults}
              onResultClick={handleSearchResultClick}
              onClose={() => setShowSearch(false)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
