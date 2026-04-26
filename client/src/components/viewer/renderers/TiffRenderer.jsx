import { Empty, Spin } from "antd";
import { forwardRef, useCallback, useEffect, useState } from "react";

const TiffRenderer = forwardRef(function TiffRenderer(
  { file, page = 1, scale, onLoad, onError },
  ref, 
) {
  const [loading, setLoading] = useState(true);
  const [pages, setPages] = useState([]);
  const [error, setError] = useState(null);

  const decodeTiff = useCallback(async (arrayBuffer) => {
    try {

      const UTIF = await import("utif");

      const ifds = UTIF.decode(arrayBuffer);

      if (!ifds || ifds.length === 0) {
        throw new Error("No pages found in TIFF file");
      }

      const decodedPages = [];

      for (let i = 0; i < ifds.length; i++) {
        const ifd = ifds[i];
        UTIF.decodeImage(arrayBuffer, ifd);
        const rgba = UTIF.toRGBA8(ifd);

        const canvas = document.createElement("canvas");
        canvas.width = ifd.width;
        canvas.height = ifd.height;

        const ctx = canvas.getContext("2d");
        const imageData = ctx.createImageData(ifd.width, ifd.height);
        imageData.data.set(rgba);
        ctx.putImageData(imageData, 0, 0);

        decodedPages.push({
          dataUrl: canvas.toDataURL("image/png"),
          width: ifd.width,
          height: ifd.height,
        });
      }

      return decodedPages;
    } catch (err) {
      console.error("TIFF decode error:", err);
      throw err;
    }
  }, []);

  useEffect(() => {
    const loadTiff = async () => {
      setLoading(true);
      setError(null);

      try {
        let arrayBuffer;

        if (typeof file === "string") {

          const response = await fetch(file);
          if (!response.ok) {
            throw new Error(`Failed to fetch TIFF: ${response.statusText}`);
          }
          arrayBuffer = await response.arrayBuffer();
        } else if (file instanceof File || file instanceof Blob) {

          arrayBuffer = await file.arrayBuffer();
        } else if (file instanceof ArrayBuffer) {
          arrayBuffer = file;
        } else {
          throw new Error("Invalid file input");
        }

        const decodedPages = await decodeTiff(arrayBuffer);
        setPages(decodedPages);

        if (decodedPages.length > 0) {
          const firstPage = decodedPages[0];
          onLoad?.({
            numPages: decodedPages.length,
            width: firstPage.width,
            height: firstPage.height,
          });
        }
      } catch (err) {
        console.error("Failed to load TIFF:", err);
        setError(err.message);
        onError?.(err);
      } finally {
        setLoading(false);
      }
    };

    if (file) {
      loadTiff();
    }
  }, [file, decodeTiff, onLoad, onError]);

  if (loading) {
    return (
      <div
        style={{
          width: 600,
          height: 800,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f5f5f5",
        }}
      >
        <Spin size="large" tip="Loading TIFF..." />
      </div>
    );
  }

  if (error) {
    return (
      <Empty
        description={`Failed to load TIFF: ${error}`}
        style={{ padding: 40 }}
      />
    );
  }

  if (!pages.length || !pages[page - 1]) {
    return <Empty description="No pages available" style={{ padding: 40 }} />;
  }

  const currentPage = pages[page - 1];

  return (
    <div style={{ position: "relative" }}>
      <img
        src={currentPage.dataUrl}
        alt={`TIFF Page ${page}`}
        style={{
          display: "block",
          maxWidth: "100%",
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          transition: "transform 0.1s ease",
        }}
      />
    </div>
  );
});

export default TiffRenderer;
