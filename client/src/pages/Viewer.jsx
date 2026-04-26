import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ReloadOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Descriptions,
  Empty,
  Select,
  Space,
  Spin,
  Tag,
  Tabs,
  Tooltip,
  Typography,
  message,
} from "antd";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { UnifiedViewer } from "../components/viewer";
import {
  fetchDocumentFile,
  getDocument,
  getOCR,
  getSchemas,
  postProcessDocument,
  reprocessOCR,
} from "../services/documentService";
import "./Viewer.css";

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
  const [fileBlobUrl, setFileBlobUrl] = useState(null); // revokable blob URL
  const [error, setError] = useState(null);

  // Extraction state
  const [schemas, setSchemas] = useState({});
  const [selectedSchema, setSelectedSchema] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [extractResult, setExtractResult] = useState(null);
  const [extractError, setExtractError] = useState(null);
  // activeField: { key, value } — the extraction field whose value is highlighted in the doc
  const [activeField, setActiveField] = useState(null);
  // Incrementing version — bumped on every field click so the viewer always re-navigates
  // even when the same field (same highlightText value) is clicked after scrolling away.
  const [highlightVersion, setHighlightVersion] = useState(0);
  // Per-field candidate selection: key → chosen candidate string
  const [fieldSelections, setFieldSelections] = useState({});

  // Load document info and fetch file as an authenticated blob URL
  useEffect(() => {
    let revoked = false;
    const loadDocument = async () => {
      setLoading(true);
      setError(null);
      // Revoke any previous blob URL to avoid memory leaks
      setFileBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setFileUrl(null);
      try {
        const doc = await getDocument(id);
        if (doc) {
          setDocument(doc);
          // Fetch the file with auth and expose it as a temporary blob URL
          const blobUrl = await fetchDocumentFile(id);
          if (!revoked) {
            setFileBlobUrl(blobUrl);
            setFileUrl(blobUrl);
          } else {
            URL.revokeObjectURL(blobUrl);
          }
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
    return () => {
      // Revoke blob URL on unmount or when id changes
      revoked = true;
      setFileBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [id]);

  // Load available schemas once
  useEffect(() => {
    getSchemas()
      .then((data) => setSchemas(data))
      .catch(() => {}); // non-critical — extraction just won't be available
  }, []);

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
          }, 800);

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

  // Sync per-field selections whenever a new extraction result arrives
  useEffect(() => {
    if (!extractResult) return;
    const initial = {};
    Object.entries(extractResult.data || {}).forEach(([k, v]) => {
      if (v != null) initial[k] = String(v);
    });
    setFieldSelections(initial);
  }, [extractResult]);

  // Run extraction for this document
  const handleExtract = async () => {
    if (ocrStatus !== "completed") {
      message.warning("OCR must complete before extracting");
      return;
    }
    setExtracting(true);
    setExtractResult(null);
    setExtractError(null);
    try {
      const result = await postProcessDocument(id, selectedSchema || undefined);
      setExtractResult(result);
      setActiveField(null);
    } catch (e) {
      setExtractError(e.message);
    } finally {
      setExtracting(false);
    }
  };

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
            highlightText={activeField?.value ?? null}
            highlightVersion={highlightVersion}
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
                      <pre className="ocr-text">
                        {activeField?.value
                          ? (() => {
                              const q = activeField.value;
                              const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                              const parts = ocrText.split(new RegExp(`(${escaped})`, 'gi'));
                              return parts.map((p, i) =>
                                i % 2 === 1
                                  ? <mark key={i} className="ocr-text-highlight">{p}</mark>
                                  : p
                              );
                            })()
                          : ocrText}
                      </pre>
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
                    key: "extract",
                    label: (
                      <span>
                        <ExperimentOutlined style={{ marginRight: 4 }} />
                        Extract
                      </span>
                    ),
                    children: (
                      <div className="extract-panel">
                        {/* Schema selector + run */}
                        <div className="extract-controls">
                          <Select
                            placeholder="Auto-detect schema"
                            allowClear
                            value={selectedSchema}
                            onChange={setSelectedSchema}
                            options={Object.keys(schemas).map((t) => ({
                              value: t,
                              label: t,
                            }))}
                            style={{ flex: 1 }}
                            size="small"
                          />
                          <Button
                            type="primary"
                            size="small"
                            icon={<ExperimentOutlined />}
                            loading={extracting}
                            onClick={handleExtract}
                            disabled={ocrStatus !== "completed"}
                          >
                            Run
                          </Button>
                        </div>

                        {ocrStatus !== "completed" && (
                          <Alert
                            type="info"
                            message="Waiting for OCR to complete"
                            showIcon
                            style={{ marginTop: 8 }}
                            banner
                          />
                        )}

                        {extractError && (
                          <Alert
                            type="error"
                            message={extractError}
                            showIcon
                            style={{ marginTop: 8 }}
                          />
                        )}

                        {extractResult && (
                          <div className="extract-result">
                            <div className="extract-result-header">
                              <Tag
                                color={
                                  extractResult.valid ? "success" : "warning"
                                }
                                icon={
                                  extractResult.valid ? (
                                    <CheckCircleOutlined />
                                  ) : (
                                    <CloseCircleOutlined />
                                  )
                                }
                              >
                                {extractResult.valid ? "Valid" : "Invalid"}
                              </Tag>
                              <Tag color="blue">{extractResult.document_type}</Tag>
                            </div>

                            {extractResult.errors?.length > 0 && (
                              <Alert
                                type="warning"
                                style={{ marginBottom: 8, fontSize: 12 }}
                                message={extractResult.errors.join(" · ")}
                              />
                            )}

                            <Descriptions
                              bordered
                              size="small"
                              column={1}
                              className="extract-descriptions"
                              items={Object.entries(
                                extractResult.data || {}
                              ).map(([k, v]) => {
                                const cands = extractResult.candidates?.[k] ?? [];
                                const selected =
                                  fieldSelections[k] ??
                                  (v != null ? String(v) : null);
                                return {
                                  key: k,
                                  label: (
                                    <Tooltip
                                      title="Click to highlight in document"
                                      placement="left"
                                    >
                                      <span
                                        className={`extract-field-label${
                                          activeField?.key === k
                                            ? " extract-field-active"
                                            : ""
                                        }`}
                                        onClick={() => {
                                          const newField =
                                            activeField?.key === k
                                              ? null
                                              : selected
                                              ? { key: k, value: selected }
                                              : null;
                                          setActiveField(newField);
                                          if (newField) {
                                            setHighlightVersion((v) => v + 1);
                                          }
                                        }}
                                      >
                                        {k}
                                      </span>
                                    </Tooltip>
                                  ),
                                  children:
                                    v !== null && v !== undefined ? (
                                      cands.length > 1 ? (
                                        <Select
                                          size="small"
                                          value={selected}
                                          options={cands.map((c) => ({
                                            value: c,
                                            label: c,
                                          }))}
                                          onChange={(newVal) => {
                                            setFieldSelections((prev) => ({
                                              ...prev,
                                              [k]: newVal,
                                            }));
                                            setActiveField({
                                              key: k,
                                              value: newVal,
                                            });
                                            setHighlightVersion((v) => v + 1);
                                          }}
                                          style={{ width: "100%" }}
                                          className="candidate-select"
                                          popupMatchSelectWidth={false}
                                        />
                                      ) : (
                                        <span className="extract-field-value">
                                          {selected ?? String(v)}
                                        </span>
                                      )
                                    ) : (
                                      <span className="extract-field-empty">
                                        —
                                      </span>
                                    ),
                                };
                              })}
                            />
                          </div>
                        )}

                        {!extractResult && !extractError && !extracting && (
                          <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description="Select a schema and click Run"
                            style={{ marginTop: 32 }}
                          />
                        )}
                      </div>
                    ),
                  },
                  {
                    key: "extracted",
                    label: "Page Text",
                    children:
                      Object.keys(extractedText).length > 0 ? (
                        <div>
                          {Object.entries(extractedText).map(([page, text]) => (
                            <div key={page} style={{ marginBottom: 16 }}>
                              <Typography.Text
                                type="secondary"
                                style={{ fontSize: 12 }}
                              >
                                Page {page}
                              </Typography.Text>
                              <Typography.Paragraph
                                ellipsis={{ rows: 5, expandable: true }}
                                style={{ fontSize: 13 }}
                              >
                                {text}
                              </Typography.Paragraph>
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
