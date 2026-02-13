import { Spin } from "antd";
import { forwardRef, useRef, useState } from "react";

const ImageRenderer = forwardRef(function ImageRenderer(
  { file, scale, onLoad, onError },
  ref, // eslint-disable-line no-unused-vars
) {
  const [imageSrc, setImageSrc] = useState(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [prevFile, setPrevFile] = useState(null);
  const [prevScale, setPrevScale] = useState(scale);
  const containerRef = useRef(null);

  // Handle file change - React 19 pattern for derived state
  if (file !== prevFile) {
    setPrevFile(file);
    setImageLoaded(false);
    setPosition({ x: 0, y: 0 });

    // Process file synchronously during render
    if (typeof file === "string") {
      setImageSrc(file);
    } else if (file instanceof File) {
      const reader = new FileReader();
      reader.onload = (e) => setImageSrc(e.target.result);
      reader.onerror = () => onError?.(new Error("Failed to read file"));
      reader.readAsDataURL(file);
    } else if (file instanceof Blob) {
      const url = URL.createObjectURL(file);
      setImageSrc(url);
    }
  }

  // Handle scale change - reset position when zooming out below 1
  if (scale !== prevScale) {
    if (scale <= 1 && prevScale > 1) {
      setPosition({ x: 0, y: 0 });
    }
    setPrevScale(scale);
  }

  const handleImageLoad = (e) => {
    const { naturalWidth, naturalHeight } = e.target;
    setImageLoaded(true);
    onLoad?.({ numPages: 1, width: naturalWidth, height: naturalHeight });
  };

  const handleImageError = () => {
    setImageLoaded(true);
    onError?.(new Error("Failed to load image"));
  };

  // Pan functionality
  const handleMouseDown = (e) => {
    if (scale > 1) {
      setIsDragging(true);
      setStartPos({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };

  const handleMouseMove = (e) => {
    if (isDragging) {
      setPosition({
        x: e.clientX - startPos.x,
        y: e.clientY - startPos.y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const isLoading = !imageLoaded;

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        overflow: "hidden",
        cursor: scale > 1 ? (isDragging ? "grabbing" : "grab") : "default",
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {isLoading && (
        <div
          style={{
            width: 600,
            height: 400,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#f5f5f5",
          }}
        >
          <Spin size="large" tip="Loading image..." />
        </div>
      )}

      {imageSrc && (
        <img
          src={imageSrc}
          alt="Document"
          onLoad={handleImageLoad}
          onError={handleImageError}
          style={{
            display: isLoading ? "none" : "block",
            maxWidth: "100%",
            transform: `scale(${scale}) translate(${position.x / scale}px, ${position.y / scale}px)`,
            transformOrigin: "top left",
            transition: isDragging ? "none" : "transform 0.1s ease",
            userSelect: "none",
            pointerEvents: "none",
          }}
          draggable={false}
        />
      )}
    </div>
  );
});

export default ImageRenderer;
