import { Spin } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import { Document, Page } from "react-pdf";

export default function ThumbnailSidebar({
  file,
  fileType,
  totalPages,
  currentPage,
  onPageSelect,
  // scale = 0.2, // For future custom thumbnail sizing
}) {
  const [loadedPages, setLoadedPages] = useState(new Set([1]));
  const containerRef = useRef(null);
  const observerRef = useRef(null);

  // Lazy load thumbnails using Intersection Observer
  useEffect(() => {
    if (!containerRef.current) return;

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const pageNum = parseInt(entry.target.dataset.page, 10);
            setLoadedPages((prev) => new Set([...prev, pageNum]));
          }
        });
      },
      {
        root: containerRef.current,
        rootMargin: "100px",
        threshold: 0.1,
      },
    );

    // Observe all thumbnail placeholders
    const placeholders = containerRef.current.querySelectorAll(
      ".thumbnail-placeholder",
    );
    placeholders.forEach((el) => observerRef.current.observe(el));

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [totalPages]);

  // Scroll to current page
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const activeThumb = container.querySelector(".thumbnail-item.active");
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [currentPage]);

  const handlePageClick = useCallback(
    (pageNum) => {
      onPageSelect(pageNum);
    },
    [onPageSelect],
  );

  // For PDF files, use react-pdf for thumbnails
  if (fileType === "pdf") {
    return (
      <div className="thumbnail-container" ref={containerRef}>
        <Document file={file} loading={null}>
          {Array.from({ length: totalPages }, (_, index) => {
            const pageNum = index + 1;
            const isLoaded = loadedPages.has(pageNum);
            const isActive = pageNum === currentPage;

            return (
              <div
                key={pageNum}
                className={`thumbnail-item ${isActive ? "active" : ""}`}
                onClick={() => handlePageClick(pageNum)}
                data-page={pageNum}
              >
                {isLoaded ? (
                  <Page
                    pageNumber={pageNum}
                    width={150}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                    loading={
                      <div
                        style={{
                          width: 150,
                          height: 200,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "#f5f5f5",
                        }}
                      >
                        <Spin size="small" />
                      </div>
                    }
                  />
                ) : (
                  <div
                    className="thumbnail-placeholder"
                    data-page={pageNum}
                    style={{
                      width: 150,
                      height: 200,
                      background: "#f5f5f5",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Spin size="small" />
                  </div>
                )}
                <div className="thumbnail-page-number">{pageNum}</div>
              </div>
            );
          })}
        </Document>
      </div>
    );
  }

  // For other multi-page documents (like TIFF), show simple numbered thumbnails
  return (
    <div className="thumbnail-container" ref={containerRef}>
      {Array.from({ length: totalPages }, (_, index) => {
        const pageNum = index + 1;
        const isActive = pageNum === currentPage;

        return (
          <div
            key={pageNum}
            className={`thumbnail-item ${isActive ? "active" : ""}`}
            onClick={() => handlePageClick(pageNum)}
          >
            <div
              style={{
                width: 150,
                height: 100,
                background: isActive ? "#e6f7ff" : "#f5f5f5",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                fontWeight: "bold",
                color: isActive ? "#1890ff" : "#999",
              }}
            >
              {pageNum}
            </div>
            <div className="thumbnail-page-number">{pageNum}</div>
          </div>
        );
      })}
    </div>
  );
}
