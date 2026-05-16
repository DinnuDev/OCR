import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  CopyOutlined,
  EditOutlined,
  ExperimentOutlined,
  FileTextOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ReloadOutlined,
  RobotOutlined,
  SaveOutlined,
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
import { UnifiedViewer } from "../../components/viewer";
import {
  ConfidenceBadge,
  ConfidenceSummary,
  FieldWithConfidence,
} from "../../components/accuracy/ConfidenceDisplay";
import {
  fetchDocumentFile,
  getDocument,
  getOCR,
  getSchemas,
  postProcessDocument,
  reprocessOCR,
} from "../../services/documentService";
import { submitFeedback } from "../../services/accuracyService";
import { reextractWithLLM } from "../../services/llmService";
import { useAuth } from "../../contexts/AuthContext";
import { VIEWER } from "../../constants/labels.js";
import "./Viewer.css";

const { Title, Text, Paragraph } = Typography;

export default function Viewer() {
  const { id } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [document, setDocument] = useState(null);
  const [ocrText, setOcrText] = useState("");
  const [ocrStatus, setOcrStatus] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [showOcrPanel, setShowOcrPanel] = useState(true);
  const [_extractedText, setExtractedText] = useState({});
  const [fileUrl, setFileUrl] = useState(null);
  const [_fileBlobUrl, setFileBlobUrl] = useState(null); 
  const [error, setError] = useState(null);

  const [schemas, setSchemas] = useState({});
  const [selectedSchema, setSelectedSchema] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [extractResult, setExtractResult] = useState(null);
  const [extractError, setExtractError] = useState(null);

  const [activeField, setActiveField] = useState(null);

  const [highlightVersion, setHighlightVersion] = useState(0);

  const [fieldSelections, setFieldSelections] = useState({});
  const [editingFields, setEditingFields] = useState({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [savingCorrections, setSavingCorrections] = useState(false);
  const [llmExtracting, setLlmExtracting] = useState(false);

  useEffect(() => {
    let revoked = false;
    const loadDocument = async () => {
      setLoading(true);
      setError(null);

      setFileBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setFileUrl(null);
      try {
        const doc = await getDocument(id);
        if (doc) {
          setDocument(doc);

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

      revoked = true;
      setFileBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    };
  }, [id]);

  useEffect(() => {
    getSchemas()
      .then((data) => setSchemas(data))
      .catch(() => {}); 
  }, []);

  useEffect(() => {
    const loadOCR = async () => {
      setOcrLoading(true);
      try {
        const res = await getOCR(id);
        setOcrText(res.data.text || "");
        setOcrStatus(res.data.status || "pending");

        if (res.data.status === "processing") {
          const pollOCR = setInterval(async () => {
            const pollRes = await getOCR(id);
            if (pollRes.data.status !== "processing") {
              setOcrText(pollRes.data.text || "");
              setOcrStatus(pollRes.data.status);
              clearInterval(pollOCR);
            }
          }, 800);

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

  useEffect(() => {
    if (!extractResult) return;
    const initial = {};
    Object.entries(extractResult.data || {}).forEach(([k, v]) => {
      if (v != null) initial[k] = String(v);
    });
    setFieldSelections(initial);
  }, [extractResult]);

  const handleLlmExtract = async () => {
    setLlmExtracting(true);
    try {
      const result = await reextractWithLLM(token, id);
      message.success(`LLM re-extracted ${result.field_count} field(s).`);
      // Re-run normal extraction to merge results into UI
      await handleExtract();
    } catch (e) {
      message.error(`LLM extraction failed: ${e.message}`);
    } finally {
      setLlmExtracting(false);
    }
  };

  const handleExtract = async () => {
    if (ocrStatus !== "completed") {
      message.warning(VIEWER.EXTRACT_ERROR);
      return;
    }
    setExtracting(true);
    setExtractResult(null);
    setExtractError(null);
    setFieldSelections({});
    setEditingFields({});
    setHasUnsavedChanges(false);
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

  const handleSaveAllCorrections = async () => {
    const correctionsList = Object.entries(fieldSelections)
      .filter(([fieldName, correctedValue]) => {
        const originalValue = extractResult?.data?.[fieldName];
        return correctedValue !== originalValue && correctedValue != null;
      })
      .map(([fieldName, correctedValue]) => ({
        field_name: fieldName,
        extracted_value: extractResult?.data?.[fieldName],
        corrected_value: correctedValue,
      }));

    if (correctionsList.length === 0) {
      message.info("No changes to submit");
      return;
    }

    setSavingCorrections(true);
    try {
      await submitFeedback({
        document_id: id,
        document_type: extractResult.document_type,
        corrections: correctionsList,
      });

      message.success(
        `${correctionsList.length} correction(s) submitted! The ML model will learn from this.`,
        5
      );
      
      // Update the extract result with corrected values
      setExtractResult((prev) => ({
        ...prev,
        data: { ...prev.data, ...fieldSelections },
      }));
      
      setHasUnsavedChanges(false);
      setEditingFields({});
    } catch (error) {
      message.error(`Failed to submit corrections: ${error.message}`);
    } finally {
      setSavingCorrections(false);
    }
  };

  const handleTextExtracted = useCallback((text, pageNum) => {
    setExtractedText((prev) => ({ ...prev, [pageNum]: text }));
  }, []);

  const handleTextSelected = useCallback((selectedText) => {
    if (selectedText) {
      message.info(
        `Selected text: "${selectedText.substring(0, 50)}${selectedText.length > 50 ? "..." : ""}"`,
      );
    }
  }, []);

  const handleReprocessOCR = async () => {
    setOcrLoading(true);
    try {
      const result = await reprocessOCR(id);
      setOcrText(result.text);
      message.success(VIEWER.REPROCESS_SUCCESS);
    } catch {
      message.error(VIEWER.REPROCESS_ERROR);
    } finally {
      setOcrLoading(false);
    }
  };

  const handleCopyText = () => {
    if (ocrText) {
      navigator.clipboard
        .writeText(ocrText)
        .then(() => {
          message.success(VIEWER.COPY_SUCCESS);
        })
        .catch(() => {
          message.error(VIEWER.COPY_ERROR);
        });
    }
  };

  if (loading) {
    return (
      <div
        className="loading-overlay u-loading-overlay"
        
      >
        <Spin size="large" tip={VIEWER.LOADING} />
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
              <WarningOutlined /> {error || VIEWER.NOT_FOUND}
            </Text>
            <Text type="secondary">
              The document may have been deleted or the ID is invalid.
            </Text>
          </Space>
        }
        className="u-mt-100"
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
      className="u-ui-105"
    >

      <div
        className="u-ui-104"
      >
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>
            Back
          </Button>
          <Title level={4} className="u-m-0">
            <FileTextOutlined className="u-mr-8" />
            {document.name}
          </Title>
        </Space>
        <Space>
          <Tooltip title={showOcrPanel ? VIEWER.HIDE_OCR_TOOLTIP : VIEWER.SHOW_OCR_TOOLTIP}>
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

      <div className="viewer-container u-flex-1" >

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
            className="u-ui-103"
          >
            <Alert
              type="info"
              message="Preview Not Available"
              description="This is a sample document. Upload a new file to see the full preview."
              showIcon
            />
          </div>
        )}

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
                      <div className="u-ui-22">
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
                      <div className="u-ui-22">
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
                        <ExperimentOutlined className="u-mr-4" />
                        Extract
                      </span>
                    ),
                    children: (
                      <div className="extract-panel">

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
                            className="u-flex-1"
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
                          {extractResult && (
                            <Button
                              size="small"
                              icon={<RobotOutlined />}
                              loading={llmExtracting}
                              onClick={handleLlmExtract}
                              disabled={ocrStatus !== "completed"}
                              title="Re-extract weak fields using LLM"
                            >
                              LLM
                            </Button>
                          )}
                        </div>

                        {ocrStatus !== "completed" && (
                          <Alert
                            type="info"
                            message="Waiting for OCR to complete"
                            showIcon
                            className="u-mt-8"
                            banner
                          />
                        )}

                        {extractError && (
                          <Alert
                            type="error"
                            message={extractError}
                            showIcon
                            className="u-mt-8"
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

                            {extractResult.confidence && (
                              <ConfidenceSummary confidenceData={extractResult.confidence} />
                            )}

                            {extractResult.errors?.length > 0 && (
                              <Alert
                                type="warning"
                                className="u-ui-102"
                                message={extractResult.errors.join(" · ")}
                              />
                            )}

                            {hasUnsavedChanges && (
                              <Alert
                                type="warning"
                                message="You have unsaved changes"
                                action={
                                  <Button
                                    size="small"
                                    type="primary"
                                    icon={<SaveOutlined />}
                                    onClick={handleSaveAllCorrections}
                                    loading={savingCorrections}
                                  >
                                    Save All Corrections
                                  </Button>
                                }
                                showIcon
                                className="u-mb-12"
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
                                const conf = extractResult.confidence?.[k];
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
                                  children: (
                                    <FieldWithConfidence
                                      fieldName={k}
                                      value={selected}
                                      confidence={conf?.confidence}
                                      method={conf?.method}
                                      candidates={cands}
                                      documentId={id}
                                      documentType={extractResult.document_type}
                                      isEditing={editingFields[k] || false}
                                      onEditChange={(field, editing) => {
                                        setEditingFields((prev) => ({
                                          ...prev,
                                          [field]: editing,
                                        }));
                                      }}
                                      onCorrectionSubmitted={(field, correctedValue) => {
                                        setFieldSelections((prev) => {
                                          const newSelections = {
                                            ...prev,
                                            [field]: correctedValue,
                                          };
                                          // Check if there are any changes
                                          const hasChanges = Object.entries(newSelections).some(
                                            ([f, v]) => v !== extractResult?.data?.[f]
                                          );
                                          setHasUnsavedChanges(hasChanges);
                                          return newSelections;
                                        });
                                      }}
                                    />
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
                            className="u-mt-32"
                          />
                        )}
                      </div>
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
