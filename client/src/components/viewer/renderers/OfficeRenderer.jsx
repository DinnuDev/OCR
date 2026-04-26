import {
  FileExcelOutlined,
  FilePptOutlined,
  FileWordOutlined,
} from "@ant-design/icons";
import { Button, Empty, Result, Spin } from "antd";
import { forwardRef, useEffect, useState } from "react";

const OfficeRenderer = forwardRef(function OfficeRenderer(
  { file, scale, onLoad, onError },
  ref, 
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

        const ext = fileName.split(".").pop()?.toLowerCase();
        setFileType(ext);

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

        else if (ext === "xlsx" || ext === "xls") {

          setContent({
            type: "unsupported",
            message:
              "Excel preview requires server-side conversion for full fidelity",
          });
          onLoad?.({ numPages: 1, width: 800, height: 600 });
        }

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
        className="u-ui-20"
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

  if (content.type === "html") {
    return (
      <div
        className="u-ui-19" style={{ transform: `scale(${scale})` }}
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
          <div className="u-ui-18">
            Note: Some formatting may not be preserved in the preview.
          </div>
        )}
      </div>
    );
  }

  if (content.type === "unsupported") {
    const icons = {
      xlsx: <FileExcelOutlined className="u-ui-17" />,
      xls: <FileExcelOutlined className="u-ui-17" />,
      pptx: <FilePptOutlined className="u-ui-16" />,
      ppt: <FilePptOutlined className="u-ui-16" />,
      default: <FileWordOutlined className="u-ui-15" />,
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
