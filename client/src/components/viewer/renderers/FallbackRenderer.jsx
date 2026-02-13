import { DownloadOutlined, FileUnknownOutlined } from "@ant-design/icons";
import { Button, Result, Typography } from "antd";
import { forwardRef } from "react";

const { Text } = Typography;

const FallbackRenderer = forwardRef(function FallbackRenderer(
  { file, onLoad },
  ref, // eslint-disable-line no-unused-vars
) {
  // Get file info
  let fileName = "Unknown file";
  let fileSize = null;
  let fileUrl = null;

  if (typeof file === "string") {
    fileName = file.split("/").pop() || file;
    fileUrl = file;
  } else if (file instanceof File) {
    fileName = file.name;
    fileSize = file.size;
  }

  const ext = fileName.split(".").pop()?.toUpperCase() || "UNKNOWN";

  // Notify parent that we've "loaded" (even though we can't display)
  if (onLoad) {
    setTimeout(() => onLoad({ numPages: 1, width: 400, height: 300 }), 0);
  }

  const formatFileSize = (bytes) => {
    if (!bytes) return null;
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <Result
      icon={<FileUnknownOutlined style={{ fontSize: 64, color: "#d9d9d9" }} />}
      title="Preview Not Available"
      subTitle={
        <div>
          <Text>
            This file type ({ext}) cannot be previewed in the browser.
          </Text>
          <br />
          <Text type="secondary">File: {fileName}</Text>
          {fileSize && (
            <>
              <br />
              <Text type="secondary">Size: {formatFileSize(fileSize)}</Text>
            </>
          )}
        </div>
      }
      extra={
        fileUrl && (
          <Button
            type="primary"
            icon={<DownloadOutlined />}
            href={fileUrl}
            download={fileName}
          >
            Download File
          </Button>
        )
      }
    />
  );
});

export default FallbackRenderer;
