import {
  FileExcelOutlined,
  FilePptOutlined,
  FileWordOutlined,
} from "@ant-design/icons";
import { Button, Empty, Result, Spin } from "antd";
import { forwardRef, useEffect, useState } from "react";

const OfficeRenderer = forwardRef(function OfficeRenderer(
  { file, scale, onLoad, onError },
  ref, // eslint-disable-line no-unused-vars
) {
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState(null);
  const [fileType, setFileType] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadDocument = async () => {
      setLoading(true);
      setError(null);

      try {
        let arrayBuffer;
        let fileName = "";

        if (typeof file === "string") {
          fileName = file;
          const response = await fetch(file);
          if (!response.ok) {
            throw new Error(`Failed to fetch document: ${response.statusText}`);
          }
          arrayBuffer = await response.arrayBuffer();
        } else if (file instanceof File) {
          fileName = file.name;
          arrayBuffer = await file.arrayBuffer();
        } else {
          throw new Error("Invalid file input");
        }

        // Determine file type
        const ext = fileName.split(".").pop()?.toLowerCase();
        setFileType(ext);

        // Handle DOCX with mammoth
        if (ext === "docx" || ext === "doc") {
          const mammoth = await import("mammoth");
          const result = await mammoth.convertToHtml({ arrayBuffer });
          setContent({
            type: "html",
            data: result.value,
            messages: result.messages,
          });
          onLoad?.({ numPages: 1, width: 800, height: 1000 });
        }
        // Handle XLSX (basic display)
        else if (ext === "xlsx" || ext === "xls") {
          // For now, show a placeholder - full implementation would use SheetJS
          setContent({
            type: "unsupported",
            message:
              "Excel preview requires server-side conversion for full fidelity",
          });
          onLoad?.({ numPages: 1, width: 800, height: 600 });
        }
        // Handle PPTX
        else if (ext === "pptx" || ext === "ppt") {
          setContent({
            type: "unsupported",
            message: "PowerPoint preview requires server-side conversion",
          });
          onLoad?.({ numPages: 1, width: 800, height: 600 });
        } else {
          setContent({
            type: "unsupported",
            message: `Unsupported Office format: ${ext}`,
          });
        }
      } catch (err) {
        console.error("Failed to load Office document:", err);
        setError(err.message);
        onError?.(err);
      } finally {
        setLoading(false);
      }
    };

    if (file) {
      loadDocument();
    }
  }, [file, onLoad, onError]);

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
        <Spin size="large" tip="Loading document..." />
      </div>
    );
  }

  if (error) {
    return (
      <Result status="error" title="Failed to load document" subTitle={error} />
    );
  }

  if (!content) {
    return <Empty description="No content available" />;
  }

  // Render HTML content (DOCX)
  if (content.type === "html") {
    return (
      <div
        style={{
          background: "#fff",
          padding: 40,
          maxWidth: 800,
          margin: "0 auto",
          transform: `scale(${scale})`,
          transformOrigin: "top center",
          transition: "transform 0.1s ease",
        }}
      >
        <div
          dangerouslySetInnerHTML={{ __html: content.data }}
          style={{
            fontFamily: "Calibri, Arial, sans-serif",
            fontSize: 14,
            lineHeight: 1.6,
          }}
        />
        {content.messages?.length > 0 && (
          <div style={{ marginTop: 20, color: "#faad14", fontSize: 12 }}>
            Note: Some formatting may not be preserved in the preview.
          </div>
        )}
      </div>
    );
  }

  // Show unsupported message
  if (content.type === "unsupported") {
    const icons = {
      xlsx: <FileExcelOutlined style={{ fontSize: 64, color: "#52c41a" }} />,
      xls: <FileExcelOutlined style={{ fontSize: 64, color: "#52c41a" }} />,
      pptx: <FilePptOutlined style={{ fontSize: 64, color: "#ff7a45" }} />,
      ppt: <FilePptOutlined style={{ fontSize: 64, color: "#ff7a45" }} />,
      default: <FileWordOutlined style={{ fontSize: 64, color: "#1890ff" }} />,
    };

    return (
      <Result
        icon={icons[fileType] || icons.default}
        title="Preview Not Available"
        subTitle={content.message}
        extra={
          <Button
            type="primary"
            href={typeof file === "string" ? file : undefined}
          >
            Download to View
          </Button>
        }
      />
    );
  }

  return <Empty description="Unable to render document" />;
});

export default OfficeRenderer;
