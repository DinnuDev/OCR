import { Spin } from "antd";
import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Document, Page } from "react-pdf";

const PdfRenderer = forwardRef(function PdfRenderer(
  { file, page, scale, onLoad, onError, onTextExtract, highlightText },
  ref,
) {
  const [numPages, setNumPages] = useState(null);
  const [pageWidth, setPageWidth] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const [textContent, setTextContent] = useState({});
  const documentRef = useRef(null);
  // Stable refs — always reflect latest state values inside async callbacks
  const numPagesRef = useRef(null);
  const textContentRef = useRef({});

  const handleDocumentLoadSuccess = ({ numPages: n }) => {
    numPagesRef.current = n;
    setNumPages(n);
    // Notify parent of total page count immediately (before any page loads)
    onLoad?.({ numPages: n, width: 0, height: 0 });
  };

  const handlePageLoadSuccess = (pageInfo) => {
    const { width, height } = pageInfo;
    setPageWidth(width);
    setPageHeight(height);
    // numPagesRef is always current — avoids stale-closure bug with state
    onLoad?.({ numPages: numPagesRef.current ?? numPages, width, height });
    // Auto-extract text so the Page Text tab populates automatically
    if (documentRef.current) {
      extractTextContent(documentRef.current, page);
    }
  };

  const handleDocumentLoadError = (error) => {
    console.error("Failed to load PDF:", error);
    onError?.(error);
  };

  // Extract text content for search
  const extractTextContent = async (pdfDocument, pageNum) => {
    try {
      const pdfPage = await pdfDocument.getPage(pageNum);
      const content = await pdfPage.getTextContent();
      const text = content.items.map((item) => item.str).join(" ");
      // Keep ref in sync first (immediately available to callers)
      textContentRef.current = { ...textContentRef.current, [pageNum]: text };
      setTextContent((prev) => ({ ...prev, [pageNum]: text }));
      onTextExtract?.(text, pageNum);
      return text;
    } catch (err) {
      console.error("Failed to extract text:", err);
      return "";
    }
  };

  // Search implementation
  const search = (query) => {
    if (!query || !textContent) return [];

    const results = [];
    const lowerQuery = query.toLowerCase();

    Object.entries(textContent).forEach(([pageNum, text]) => {
      const lowerText = text.toLowerCase();
      if (lowerText.includes(lowerQuery)) {
        const index = lowerText.indexOf(lowerQuery);
        const start = Math.max(0, index - 50);
        const end = Math.min(text.length, index + query.length + 50);
        const context = text.slice(start, end);

        // Count matches
        const matches = (lowerText.match(new RegExp(lowerQuery, "g")) || [])
          .length;

        results.push({
          page: parseInt(pageNum, 10),
          context:
            (start > 0 ? "..." : "") +
            context +
            (end < text.length ? "..." : ""),
          matches,
        });
      }
    });

    return results.sort((a, b) => a.page - b.page);
  };

  // Expose methods via ref
  useImperativeHandle(ref, () => ({
    search,
    // Always return the ref value — never stale even during async extraction
    getTextContent: () => textContentRef.current,
    extractAllText: async () => {
      if (!documentRef.current) return;
      const n = numPagesRef.current;
      if (!n) return;
      for (let i = 1; i <= n; i++) {
        if (!textContentRef.current[i]) {
          await extractTextContent(documentRef.current, i);
        }
      }
    },
  }));

  return (
    <Document
      file={file}
      onLoadSuccess={handleDocumentLoadSuccess}
      onLoadError={handleDocumentLoadError}
      loading={
        <div style={{ padding: 40, textAlign: "center" }}>
          <Spin size="large" tip="Loading PDF..." />
        </div>
      }
      inputRef={documentRef}
    >
      <Page
        pageNumber={page}
        scale={scale}
        onLoadSuccess={handlePageLoadSuccess}
        renderTextLayer={true}
        renderAnnotationLayer={true}
        customTextRenderer={
          highlightText?.trim()
            ? ({ str }) => {
                const escaped = highlightText.replace(
                  /[.*+?^${}()|[\]\\]/g,
                  "\\$&"
                );
                return str.replace(
                  new RegExp(`(${escaped})`, "gi"),
                  '<mark class="pdf-text-highlight">$1</mark>'
                );
              }
            : undefined
        }
        loading={
          <div
            style={{
              width: pageWidth * scale || 600,
              height: pageHeight * scale || 800,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#f5f5f5",
            }}
          >
            <Spin />
          </div>
        }
      />
    </Document>
  );
});

export default PdfRenderer;
