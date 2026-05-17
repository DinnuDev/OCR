import { Spin } from "antd";
import { forwardRef, useRef, useState } from "react";

const ImageRenderer = forwardRef(function ImageRenderer(
  { file, scale, onLoad, onError },
  _ref,
) {
  const [imageSrc, setImageSrc] = useState(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [startPos, setStartPos] = useState({ x: 0, y: 0 });
  const [prevFile, setPrevFile] = useState(null);
  const [prevScale, setPrevScale] = useState(scale);
  const containerRef = useRef(null);

  if (file !== prevFile) {
    setPrevFile(file);
    setImageLoaded(false);
    setPosition({ x: 0, y: 0 });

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
      className="u-ui-14" style={{ cursor: scale > 1 ? (isDragging ? "grabbing" : "grab") : "default" }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {isLoading && (
        <div
          className="u-ui-13"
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
          className="u-ui-12" style={{ display: isLoading ? "none" : "block", transform: `scale(${scale}) translate(${position.x / scale}px, ${position.y / scale}px)`, transition: isDragging ? "none" : "transform 0.1s ease" }}
          draggable={false}
        />
      )}
    </div>
  );
});

export default ImageRenderer;
