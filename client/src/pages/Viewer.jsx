import {
  ArrowLeftOutlined,
  CopyOutlined,
  FileTextOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ReloadOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Empty,
  Space,
  Spin,
  Tabs,
  Tooltip,
  Typography,
  message,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { UnifiedViewer } from "../components/viewer";
import {
  getDocument,
  getFileContent,
  getOCR,
  reprocessOCR,
} from "../services/documentService";

const { Title, Text, Paragraph } = Typography;

export default function Viewer() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [document, setDocument] = useState(null);
  const [ocrText, setOcrText] = useState("");
  const [ocrStatus, setOcrStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showOcrPanel, setShowOcrPanel] = useState(true);
  const [extractedText, setExtractedText] = useState({});
  const [fileUrl, setFileUrl] = useState(null);
  const [error, setError] = useState(null);

  // Load document info
  useEffect(() => {
    const loadDocument = async () => {
      setLoading(true);
      setError(null);
      try {
        const doc = await getDocument(id);
        if (doc) {
          setDocument(doc);
          // Get file URL from server
          const url = getFileContent(id);
          setFileUrl(url);
        } else {
          setError("Document not found");
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    loadDocument();
  }, [id]);

  // Load OCR text
  useEffect(() => {
    const loadOCR = async () => {
      setOcrLoading(true);
      try {
        const res = await getOCR(id);
        setOcrText(res.data.text || "");
        setOcrStatus(res.data.status || "pending");

        // If still processing, poll for updates
        if (res.data.status === "processing") {
          const pollOCR = setInterval(async () => {
            const pollRes = await getOCR(id);
            if (pollRes.data.status !== "processing") {
              setOcrText(pollRes.data.text || "");
              setOcrStatus(pollRes.data.status);
              clearInterval(pollOCR);
            }
          }, 2000);

          // Clear interval on unmount
          return () => clearInterval(pollOCR);
        }
      } catch (err) {
        console.error("Failed to load OCR text:", err);
        setOcrStatus("error");
      } finally {
        setOcrLoading(false);
      }
    };

    if (id && document) {
      loadOCR();
    }
  }, [id, document]);

  // Handle text extraction from viewer
  const handleTextExtracted = useCallback((text, pageNum) => {
    setExtractedText((prev) => ({ ...prev, [pageNum]: text }));
  }, []);

  // Handle text selection from TextSelectionLayer
  const handleTextSelected = useCallback((selectedText) => {
    if (selectedText) {
      message.info(
        `Selected text: "${selectedText.substring(0, 50)}${selectedText.length > 50 ? "..." : ""}"`,
      );
    }
  }, []);

  // Re-process OCR
  const handleReprocessOCR = async () => {
    setOcrLoading(true);
    try {
      const result = await reprocessOCR(id);
      setOcrText(result.text);
      message.success("OCR reprocessed successfully");
    } catch {
      message.error("Failed to reprocess OCR");
    } finally {
      setOcrLoading(false);
    }
  };

  // Copy OCR text to clipboard
  const handleCopyText = () => {
    if (ocrText) {
      navigator.clipboard
        .writeText(ocrText)
        .then(() => {
          message.success("Text copied to clipboard");
        })
        .catch(() => {
          message.error("Failed to copy text");
        });
    }
  };

  if (loading) {
    return (
      <div
        className="loading-overlay"
        style={{
          position: "relative",
          minHeight: 400,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Spin size="large" tip="Loading document..." />
      </div>
    );
  }

  if (error || !document) {
    return (
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <Space direction="vertical">
            <Text type="danger">
              <WarningOutlined /> {error || "Document not found"}
            </Text>
            <Text type="secondary">
              The document may have been deleted or the ID is invalid.
            </Text>
          </Space>
        }
        style={{ marginTop: 100 }}
      >
        <Space>
          <Button onClick={() => navigate(-1)}>Go Back</Button>
          <Button type="primary" onClick={() => navigate("/documents")}>
            View All Documents
          </Button>
        </Space>
      </Empty>
    );
  }

  return (
    <div
      style={{
        height: "calc(100vh - 64px - 48px - 48px)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <div
        style={{
          marginBottom: 16,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>
            Back
          </Button>
          <Title level={4} style={{ margin: 0 }}>
            <FileTextOutlined style={{ marginRight: 8 }} />
            {document.name}
          </Title>
        </Space>
        <Space>
          <Tooltip title={showOcrPanel ? "Hide OCR Panel" : "Show OCR Panel"}>
            <Button
              type={showOcrPanel ? "primary" : "default"}
              icon={
                showOcrPanel ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />
              }
              onClick={() => setShowOcrPanel(!showOcrPanel)}
            >
              OCR Results
            </Button>
          </Tooltip>
        </Space>
      </div>

      {/* Main Content */}
      <div className="viewer-container" style={{ flex: 1 }}>
        {/* Document Viewer */}
        {fileUrl ? (
          <UnifiedViewer
            file={fileUrl}
            fileType={document.type}
            documentId={id}
            onTextExtracted={handleTextExtracted}
            onTextSelected={handleTextSelected}
            ocrText={ocrText}
            showThumbnails={document.pages > 1}
            showAnnotations={true}
          />
        ) : (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#f5f5f5",
              borderRadius: 8,
            }}
          >
            <Alert
              type="info"
              message="Preview Not Available"
              description="This is a sample document. Upload a new file to see the full preview."
              showIcon
            />
          </div>
        )}

        {/* OCR Panel */}
        {showOcrPanel && (
          <div className="ocr-panel">
            <div className="ocr-panel-header">
              <Text strong>OCR Results</Text>
              <Space>
                <Tooltip title="Reprocess OCR">
                  <Button
                    type="text"
                    size="small"
                    icon={<ReloadOutlined spin={ocrLoading} />}
                    onClick={handleReprocessOCR}
                    loading={ocrLoading}
                  />
                </Tooltip>
                <Tooltip title="Copy text">
                  <Button
                    type="text"
                    size="small"
                    icon={<CopyOutlined />}
                    onClick={handleCopyText}
                    disabled={!ocrText}
                  />
                </Tooltip>
              </Space>
            </div>

            <div className="ocr-panel-content">
              <Tabs
                defaultActiveKey="ocr"
                size="small"
                items={[
                  {
                    key: "ocr",
                    label: "OCR Text",
                    children: ocrLoading ? (
                      <div style={{ textAlign: "center", padding: 40 }}>
                        <Spin tip="Processing OCR..." />
                      </div>
                    ) : ocrText ? (
                      <pre className="ocr-text">{ocrText}</pre>
                    ) : ocrStatus === "failed" ? (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="OCR processing failed"
                      />
                    ) : ocrStatus === "processing" ? (
                      <div style={{ textAlign: "center", padding: 40 }}>
                        <Spin tip="Processing OCR..." />
                      </div>
                    ) : (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="No OCR text available"
                      />
                    ),
                  },
                  {
                    key: "extracted",
                    label: "Extracted Text",
                    children:
                      Object.keys(extractedText).length > 0 ? (
                        <div>
                          {Object.entries(extractedText).map(([page, text]) => (
                            <div key={page} style={{ marginBottom: 16 }}>
                              <Text type="secondary" style={{ fontSize: 12 }}>
                                Page {page}
                              </Text>
                              <Paragraph
                                ellipsis={{ rows: 5, expandable: true }}
                                style={{ fontSize: 13 }}
                              >
                                {text}
                              </Paragraph>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="Text will appear here as you navigate pages"
                        />
                      ),
                  },
                ]}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
